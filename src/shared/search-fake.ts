import { DEFAULT_TOP_K, type Search } from "./search";
import type { SearchHit } from "./types";

// 테스트용 가짜 검색. 검색어의 낱말(띄어쓰기 무시)이 든 자료를 순서대로 돌려줍니다.
// 순위를 흉내 내지 않습니다. 흐름과 검사 코드를 확인하는 데만 씁니다.

export interface FakeDoc {
  path: string;
  content: string;
  where?: string;
}

export interface FakeSearch extends Search {
  readonly queries: string[];
  readonly refreshes: number;
}

function squash(text: string): string {
  return text.replace(/\s/gu, "");
}

export function createFakeSearch(docs: FakeDoc[] = []): FakeSearch {
  const queries: string[] = [];
  let refreshes = 0;
  return {
    queries,
    get refreshes() {
      return refreshes;
    },
    async refresh() {
      refreshes += 1;
    },
    async search(query: string, topK = DEFAULT_TOP_K): Promise<SearchHit[]> {
      queries.push(query);
      const words = [squash(query), ...query.split(/\s+/).map(squash)].filter((w) => w.length >= 2);
      return docs
        .filter((doc) => words.some((w) => squash(doc.content).includes(w)))
        .slice(0, topK)
        .map((doc, i) => ({ number: i + 1, path: doc.path, where: doc.where ?? "", content: doc.content }));
    },
    async readText(path: string) {
      return docs.find((doc) => doc.path === path)?.content ?? null;
    },
    async close() {},
  };
}
