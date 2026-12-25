from typing import List
import httpx
from src.core.config import settings


def _embeddings_url() -> str:
    return f"{settings.ZHIPUAI_API_BASE.rstrip('/')}/embeddings"


async def embed_text(text: str) -> List[float]:
    """Create an embedding with ZhipuAI embedding-3.

    ZhipuAI embedding-3 supports 256, 512, 1024, and 2048 dimensions.
    The document_sections.embedding column and both SQL search functions
    use vector(1024), so ask for 1024 dimensions.
    """
    payload = {
        "model": settings.EMBEDDING_MODEL,
        "input": text,
        "dimensions": settings.EMBEDDING_DIMENSIONS,
    }
    headers = {
        "Authorization": f"Bearer {settings.ZHIPUAI_API_KEY}",
        "Content-Type": "application/json",
    }
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(_embeddings_url(), json=payload, headers=headers)

    if response.status_code >= 400:
        raise RuntimeError(
            f"ZhipuAI embedding failed ({response.status_code}): {response.text[:300]}"
        )

    data = response.json()
    try:
        embedding = data["data"][0]["embedding"]
    except (KeyError, IndexError, TypeError) as exc:
        raise RuntimeError(
            f"Unexpected ZhipuAI embedding response: {str(data)[:300]}"
        ) from exc

    if len(embedding) != settings.EMBEDDING_DIMENSIONS:
        raise RuntimeError(
            f"Expected {settings.EMBEDDING_DIMENSIONS} dimensions, got {len(embedding)}"
        )
    return embedding
