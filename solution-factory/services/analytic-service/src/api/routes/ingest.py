import hashlib
from fastapi import APIRouter, HTTPException, UploadFile, File
from src.core.robust_extractor import extractor
from src.core.embeddings import embed_text
from src.core.config import settings
from supabase import create_client, Client
from pydantic import BaseModel
from typing import List, Dict

router = APIRouter()

class IngestRequest(BaseModel):
    document_id: str
    user_id: str

class UrlIngestRequest(BaseModel):
    url: str
    case_id: str
    user_id: str

# Initialize Supabase client
supabase: Client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)

async def _embed_text(text: str) -> List[float]:
    """Generate a 1024-dim ZhipuAI embedding (same model as analysis_chain.py)."""
    return await embed_text(text)


async def _build_sections(chunks: List[str], document_id: str, case_id, user_id: str, prefix: str) -> tuple[List[Dict], int]:
    """Create embedded document_sections rows for non-empty chunks.

    Returns (sections, failed_count) so callers can tell a partial or total
    embedding failure apart from a document with no text.
    """
    sections = []
    failed = 0
    for i, chunk in enumerate(chunks):
        chunk = chunk.strip()
        if not chunk:
            continue
        content = f"{prefix(i + 1)} {chunk}" if prefix else chunk
        try:
            embedding = await _embed_text(content)
        except Exception as e:
            failed += 1
            print(f"   ... Embedding failed for chunk {i + 1}: {e}")
            continue
        sections.append({
            "document_id": document_id,
            "case_id": case_id,
            "user_id": user_id,
            "content": content,
            "embedding": embedding,
            "metadata": {"type": "markdown_chunk", "page": i + 1},
        })
    return sections, failed


@router.post("/parse-pdf")
async def parse_pdf(file: UploadFile = File(...)):
    try:
        content = await file.read()
        markdown_text = extractor.extract_from_pdf(content)
        return {
            "success": True,
            "markdown": markdown_text,
            "page_count": 1 # MarkItDown treats as one doc
        }
    except HTTPException:
        raise
    except Exception as e:
        print(f"PDF Robust Parse Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/process-document")
async def process_document(request: IngestRequest):
    """
    Downloads document from Supabase storage, extracts its content, embeds it,
    and stores the sections for RAG retrieval.
    """
    document_id = request.document_id
    try:
        # 1. Get document record
        print(f"📡 Robust Processing Document: {document_id}")
        doc_res = supabase.table("case_documents").select("*").eq("id", document_id).maybe_single().execute()
        
        if not doc_res or not doc_res.data:
            raise HTTPException(status_code=404, detail="Document not found in database")
        
        doc = doc_res.data
        storage_path = doc["storage_path"]
        case_id = doc.get("case_id")
        user_id = doc.get("user_id") or request.user_id
        
        # 2. Download from Supabase
        print(f"   ... Downloading: {storage_path}")
        file_bytes = supabase.storage.from_("case-files").download(storage_path)
        
        # 3. Robust Extraction
        print(f"   ... Running Robust Markdown Extraction")
        markdown_content = extractor.extract_from_pdf(file_bytes)
        
        # 4. Store embedded sections back in the DB for RAG
        # We split by double newline to simulate "pages" or chunks for the existing RAG logic
        chunks = markdown_content.split('\n\n')
        
        section_data, failed_chunks = await _build_sections(
            chunks, document_id, case_id, user_id, lambda n: f"[Page: {n}]"
        )

        if not section_data:
            # Keep the existing index: do not replace it with nothing.
            metadata = {**(doc.get("metadata") or {}), "status": "error"}
            supabase.table("case_documents").update({"metadata": metadata}).eq("id", document_id).execute()
            detail = "Embedding failed for every chunk; existing index kept." if failed_chunks else "No text found to index."
            raise HTTPException(status_code=502, detail=detail)

        # Clear old sections only after new ones are ready
        supabase.table("document_sections").delete().eq("document_id", document_id).execute()
        supabase.table("document_sections").insert(section_data).execute()

        # Update document status while preserving existing metadata keys
        metadata = {**(doc.get("metadata") or {}), "status": "ready", "engine": "robust_v1"}
        if failed_chunks:
            metadata["embedding_failures"] = failed_chunks
        supabase.table("case_documents").update({"metadata": metadata}).eq("id", document_id).execute()

        return {
            "success": True,
            "document_id": document_id,
            "chunk_count": len(section_data),
            "failed_chunk_count": failed_chunks,
            "preview": markdown_content[:500]
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Robust Ingestion Error: {e}")
        try:
            doc_res = supabase.table("case_documents").select("metadata").eq("id", document_id).maybe_single().execute()
            if doc_res and doc_res.data:
                metadata = {**(doc_res.data.get("metadata") or {}), "status": "error"}
                supabase.table("case_documents").update({"metadata": metadata}).eq("id", document_id).execute()
        except Exception as status_err:
            print(f"   ... Could not mark document as error: {status_err}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/process-url")
async def process_url(request: UrlIngestRequest):
    """
    Scrapes a URL using Playwright and saves it as a virtual document.
    """
    try:
        print(f"📡 Scaping URL: {request.url}")
        markdown_content = await extractor.extract_from_url(request.url)
        
        url_hash = hashlib.sha256(request.url.encode("utf-8")).hexdigest()[:16]
        # Create a virtual document record
        doc_record = supabase.table("case_documents").insert({
            "user_id": request.user_id,
            "case_id": request.case_id,
            "file_name": f"Web: {request.url[:30]}...",
            "file_type": "text/markdown",
            "storage_path": f"web/{request.user_id}/{url_hash}",
            "metadata": {"source": "url", "url": request.url, "status": "ready"}
        }).select().single().execute()
        
        doc_id = doc_record.data["id"]
        
        # Insert embedded chunks
        chunks = markdown_content.split('\n\n')
        section_data, failed_chunks = await _build_sections(
            chunks, doc_id, request.case_id, request.user_id,
            lambda _n: f"[WebSource: {request.url}]"
        )

        if not section_data:
            supabase.table("case_documents").update({
                "metadata": {"source": "url", "url": request.url, "status": "error"}
            }).eq("id", doc_id).execute()
            detail = "Embedding failed for every chunk of the URL." if failed_chunks else "No text found to index."
            raise HTTPException(status_code=502, detail=detail)

        supabase.table("document_sections").insert(section_data).execute()
        if failed_chunks:
            supabase.table("case_documents").update({
                "metadata": {"source": "url", "url": request.url, "status": "ready", "embedding_failures": failed_chunks}
            }).eq("id", doc_id).execute()

        return {"success": True, "document_id": doc_id, "chunk_count": len(section_data), "failed_chunk_count": failed_chunks}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ URL Scrape Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
