import { ConceptDto } from '../../../choidolsang/concepts/dto/concept.dto';
import { ExpectedUpdatedAtField } from './dandelion-fields';

/** C11 돌상 컨셉 수정(전체 교체) */
export class DandelionUpdateConceptDto extends ConceptDto {
  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}

/** C12 돌상 컨셉 숨김 삭제. DELETE에 JSON 본문을 싣는다. 본문이 없으면 400. 되살리기 API는 없다. */
export class DandelionDeleteConceptDto {
  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}
