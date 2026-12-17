// 고객 사이트에 보이는 돌상 컨셉 조회. 지금은 더미 모듈, 나중에 백엔드 공개 API로 바꾼다.
// 가격은 사이트에 표시하지 않으므로(2026-12-17 결정) 타입에 두지 않는다.
import { dummyConceptSource } from '../content/dummy-concepts.ts';

export type Concept = {
  id: string;
  name: string;
  /** 구성품. 백오피스 입력 순서 그대로 */
  components: string[];
};

/** 공개 컨셉 목록을 사이트 표시 순서대로 돌려주는 곳 */
export type ConceptSource = {
  listPublicConcepts(): Promise<Concept[]>;
};

/** 들어온 값을 정리한다. 이름이나 id가 없는 컨셉은 뺀다. 순서는 받은 순서를 지킨다. */
export function normalizeConcepts(raw: Concept[] | null | undefined): Concept[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((concept) => concept?.id?.trim() && concept.name?.trim())
    .map((concept) => ({
      id: concept.id.trim(),
      name: concept.name.trim(),
      components: Array.isArray(concept.components)
        ? concept.components.map((item) => item.trim()).filter(Boolean)
        : [],
    }));
}

const source: ConceptSource = dummyConceptSource;

/** 공개 컨셉 목록. 실패하면 던진다(화면에서 실패 문구를 보인다). */
export async function getConcepts(): Promise<Concept[]> {
  return normalizeConcepts(await source.listPublicConcepts());
}

/** 컨셉 하나. 없으면 null */
export async function getConcept(id: string): Promise<Concept | null> {
  const concepts = await getConcepts();
  return concepts.find((concept) => concept.id === id) ?? null;
}
