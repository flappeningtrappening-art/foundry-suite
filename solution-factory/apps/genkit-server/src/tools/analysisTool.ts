import * as process from 'process';

// Response shape from the Python analysis service
export type AnalysisOutput = {
  report: string;
  citations: {
    file_name: string;
    page: number | null;
    content: string;
  }[];
  contradictions_found: boolean;
  metadata: Record<string, any>;
};

export type AnalysisInput = {
  query: string;
  caseId?: string;
  userId?: string;
  includeGeneralKnowledge?: boolean;
};

/** Call the Python analysis service directly and return its typed response. */
export async function runAnalysis(input: AnalysisInput): Promise<AnalysisOutput> {
  const analyticServiceUrl = process.env.ANALYTIC_SERVICE_URL || "http://localhost:8000/api/v1/analyze";

  console.log(`Calling analysis service at ${analyticServiceUrl}...`);

  try {
    const response = await fetch(analyticServiceUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: input.query,
        case_id: input.caseId || "00000000-0000-0000-0000-000000000000",
        user_id: input.userId || "00000000-0000-0000-0000-000000000000",
        include_general_knowledge: input.includeGeneralKnowledge || false
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Analysis Service Error (${response.status}): ${errorText}`);
    }

    const data = (await response.json()) as AnalysisOutput;
    return data;
  } catch (error: any) {
    throw new Error(`Failed to call analysis service: ${error.message}`);
  }
}
