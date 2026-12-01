CREATE TYPE "StorageObjeto" AS ENUM ('S3', 'LOCAL');

CREATE TABLE "ObjetoPendenteRemocao" (
    "id" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "storage" "StorageObjeto" NOT NULL,
    "bucket" TEXT NOT NULL DEFAULT '',
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ObjetoPendenteRemocao_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ObjetoPendenteRemocao_storage_bucket_chave_key" ON "ObjetoPendenteRemocao"("storage", "bucket", "chave");
