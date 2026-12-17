// 더미 컨셉 데이터 (1차). 백오피스 컨셉 공개 API가 생기면 이 소스를 API 소스로 바꾼다.
import type { ConceptSource } from '../lib/concepts.ts';

export const dummyConceptSource: ConceptSource = {
  listPublicConcepts() {
    return Promise.resolve([
      {
        id: 'baekja',
        name: '백자',
        components: ['백자 달항아리', '떡 3종', '과일 5종', '병풍', '상보', '돌잡이 세트', '촛대'],
      },
      {
        id: 'deulkkot',
        name: '들꽃',
        components: ['들꽃 화병', '떡 3종', '과일 5종', '상보', '돌잡이 세트'],
      },
      {
        id: 'moon-jar',
        name: '달항아리',
        components: ['달항아리', '떡 4종', '과일 5종', '병풍', '돌잡이 세트', '촛대'],
      },
      {
        id: 'modern-white',
        name: '모던 화이트',
        components: ['화이트 테이블', '떡 3종', '과일 3종', '돌잡이 세트'],
      },
    ]);
  },
};
