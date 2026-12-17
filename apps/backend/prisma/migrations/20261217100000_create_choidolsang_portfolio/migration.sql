-- 초이돌상 포트폴리오 사진(ADR-0031 결정 3). 추가만 한다(기존 표·행은 바꾸지 않는다).
-- 두 표 모두 choidolsang 스키마에 두고 admin 스키마와 외래키를 맺지 않는다(올린 관리자는 id·이름만 남긴다).
-- 사진을 지우면 행을 지우고 커밋 뒤 저장소 파일도 지운다(결정 4). 사람이 확정해야 함.
-- 단델리온 CDC publication에는 넣지 않는다.
-- CreateTable
CREATE TABLE "choidolsang"."portfolio_images" (
    "id" UUID NOT NULL,
    "originalKey" VARCHAR(300) NOT NULL,
    "originalMime" VARCHAR(50) NOT NULL,
    "originalBytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "variants" JSONB NOT NULL,
    "ogKey" VARCHAR(300),
    "createdById" UUID,
    "createdByName" VARCHAR(100),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portfolio_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "choidolsang"."portfolio_photos" (
    "id" UUID NOT NULL,
    "slotKey" VARCHAR(120) NOT NULL,
    "position" INTEGER NOT NULL,
    "imageId" UUID NOT NULL,
    "mobileImageId" UUID,
    "alt" VARCHAR(80),
    "focalX" SMALLINT NOT NULL DEFAULT 50,
    "focalY" SMALLINT NOT NULL DEFAULT 50,
    "createdById" UUID,
    "createdByName" VARCHAR(100),
    "updatedById" UUID,
    "updatedByName" VARCHAR(100),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "portfolio_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "portfolio_photos_imageId_key" ON "choidolsang"."portfolio_photos"("imageId");

-- CreateIndex
CREATE UNIQUE INDEX "portfolio_photos_mobileImageId_key" ON "choidolsang"."portfolio_photos"("mobileImageId");

-- CreateIndex
CREATE UNIQUE INDEX "portfolio_photos_slot_key_position_key" ON "choidolsang"."portfolio_photos"("slotKey", "position");

-- AddForeignKey
ALTER TABLE "choidolsang"."portfolio_photos" ADD CONSTRAINT "portfolio_photos_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "choidolsang"."portfolio_images"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choidolsang"."portfolio_photos" ADD CONSTRAINT "portfolio_photos_mobileImageId_fkey" FOREIGN KEY ("mobileImageId") REFERENCES "choidolsang"."portfolio_images"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- 순서는 1부터, 초점은 0~100%, 크기·바이트는 1 이상.
ALTER TABLE "choidolsang"."portfolio_photos" ADD CONSTRAINT "portfolio_photos_position_check" CHECK ("position" >= 1);
ALTER TABLE "choidolsang"."portfolio_photos" ADD CONSTRAINT "portfolio_photos_focal_check" CHECK ("focalX" BETWEEN 0 AND 100 AND "focalY" BETWEEN 0 AND 100);
-- 사진 파일과 모바일 사진 파일은 같은 이미지일 수 없다.
ALTER TABLE "choidolsang"."portfolio_photos" ADD CONSTRAINT "portfolio_photos_mobile_image_check" CHECK ("mobileImageId" IS NULL OR "mobileImageId" <> "imageId");
ALTER TABLE "choidolsang"."portfolio_images" ADD CONSTRAINT "portfolio_images_size_check" CHECK ("width" >= 1 AND "height" >= 1 AND "originalBytes" >= 1);
