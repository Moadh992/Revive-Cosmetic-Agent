interface KnowledgeBaseCache {
  fetchedAt: number;
  chunks: string[];
}

const CACHE_TTL_MS = 5 * 60 * 1000; // five minutes
const RETELL_API_BASE =
  process.env.RETELL_API_BASE_URL || "https://api.retellai.com";

export class KnowledgeBaseService {
  private cache: KnowledgeBaseCache | null = null;
  private knowledgeBaseId: string | undefined;

  constructor(options?: { knowledgeBaseId?: string }) {
    this.knowledgeBaseId =
      options?.knowledgeBaseId || process.env.REVIVE_COSMETIC_KB_ID;
  }

  async getContextChunks(): Promise<string[]> {
    if (!this.knowledgeBaseId) {
      return [];
    }

    if (this.cache && Date.now() - this.cache.fetchedAt < CACHE_TTL_MS) {
      return this.cache.chunks;
    }

    try {
      const kb = await this.fetchKnowledgeBase();
      if (!kb.knowledge_base_sources || kb.knowledge_base_sources.length === 0) {
        this.cache = { fetchedAt: Date.now(), chunks: [] };
        return [];
      }

      const chunks: string[] = [];
      for (const source of kb.knowledge_base_sources) {
        const content = await this.fetchSourceContent(source).catch(() => "");
        if (content) {
          const header = this.buildSourceHeader(source);
          chunks.push(`${header}\n${content}`.trim());
        }
      }

      this.cache = {
        fetchedAt: Date.now(),
        chunks,
      };
      return chunks;
    } catch (err) {
      console.error("Failed to load knowledge base:", err);
      return [];
    }
  }

  private async fetchKnowledgeBase(): Promise<any> {
    const apiKey = process.env.RETELL_API_KEY;
    if (!apiKey) {
      throw new Error("RETELL_API_KEY is not configured");
    }

    const response = await fetch(
      `${RETELL_API_BASE}/get-knowledge-base/${this.knowledgeBaseId}`,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error(
        `Knowledge base request failed with status ${response.status}`,
      );
    }

    return await response.json();
  }

  private buildSourceHeader(source: any): string {
    if (source.type === "text") {
      return source.title ? `Source: ${source.title}` : "Source: Text Snippet";
    }
    if (source.type === "document") {
      return source.filename
        ? `Source: ${source.filename}`
        : "Source: Document";
    }
    if (source.type === "url") {
      return source.url ? `Source: ${source.url}` : "Source: URL";
    }
    return "Source";
  }

  private async fetchSourceContent(source: any): Promise<string> {
    const url = source.content_url || source.file_url || source.url;
    if (!url) {
      return "";
    }

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${process.env.RETELL_API_KEY ?? ""}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch KB source ${source.source_id}`);
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const body = await response.json();
      return JSON.stringify(body);
    }

    if (contentType.includes("text")) {
      return await response.text();
    }

    const buffer = await response.arrayBuffer();
    return Buffer.from(buffer).toString("utf-8");
  }
}

export const knowledgeBaseService = new KnowledgeBaseService();

