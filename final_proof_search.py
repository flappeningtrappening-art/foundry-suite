import os
import asyncio
import json
from supabase import create_client, Client
from dotenv import load_dotenv
import httpx

# Load config (path is relative to this script, not the current directory)
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(ROOT_DIR, "solution-factory", "services", "analytic-service", ".env"))

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
ZHIPUAI_API_KEY = os.getenv("ZHIPUAI_API_KEY")
ZHIPUAI_API_BASE = os.getenv("ZHIPUAI_API_BASE", "https://open.bigmodel.cn/api/paas/v4/")

if not SUPABASE_URL or not SUPABASE_KEY or not ZHIPUAI_API_KEY:
    raise SystemExit("Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or ZHIPUAI_API_KEY in analytic-service/.env")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

async def run_final_proof(query):
    print(f"\n📡 REAL ESTATE INTELLIGENCE QUERY: '{query}'")
    
    # 1. Generate Embedding (must match the 1024-dim ZhipuAI embedding-3 used at ingest)
    response = httpx.post(
        f"{ZHIPUAI_API_BASE.rstrip('/')}/embeddings",
        headers={"Authorization": f"Bearer {ZHIPUAI_API_KEY}"},
        json={"model": "embedding-3", "input": query, "dimensions": 1024},
        timeout=60.0,
    )
    response.raise_for_status()
    query_vector = response.json()["data"][0]["embedding"]

    # 2. Hybrid Search
    try:
        rpc_response = supabase.rpc("hybrid_search", {
            "query_text": query,
            "query_embedding": query_vector,
            "match_count": 5
        }).execute()
        
        results = rpc_response.data
        
        if not results:
            print("   (No matching properties found)")
            return

        print(f"   ✅ Found {len(results)} high-confidence matches:\n")
        for i, doc in enumerate(results):
            content = doc.get('content', '')
            # Clean snippet for professional display
            clean_snippet = content[:250].replace('\n', ' ').strip()
            print(f"   [{i+1}] {clean_snippet}...")
            print(f"       Source Record ID: {doc.get('id')}\n")

    except Exception as e:
        print(f"   ❌ Search Error: {e}")

if __name__ == "__main__":
    # The ultimate "Group 3" query
    target_query = "Find properties in Alamogordo with slump block construction and mountain views"
    asyncio.run(run_final_proof(target_query))
