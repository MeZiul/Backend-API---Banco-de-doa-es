-- CreateEnum
CREATE TYPE "CategoriaReporte" AS ENUM ('ERRO_TELA', 'LENTIDAO', 'LOGIN_CONTA', 'ANUNCIO', 'NOTIFICACAO', 'SUGESTAO', 'OUTRO');

-- CreateEnum
CREATE TYPE "StatusReporte" AS ENUM ('NOVO', 'EM_ANALISE', 'RESOLVIDO', 'DESCARTADO');

-- CreateTable
CREATE TABLE "ReporteProblema" (
    "id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "categoria" "CategoriaReporte" NOT NULL,
    "pagina" VARCHAR(300),
    "descricao" VARCHAR(2000) NOT NULL,
    "passos" VARCHAR(2000),
    "email_contato" VARCHAR(254),
    "navegador" VARCHAR(500),
    "status" "StatusReporte" NOT NULL DEFAULT 'NOVO',
    "nota_admin" VARCHAR(1000),
    "data_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data_atualizacao" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReporteProblema_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReporteProblema_status_data_criacao_idx" ON "ReporteProblema"("status", "data_criacao" DESC);

-- CreateIndex
CREATE INDEX "ReporteProblema_categoria_idx" ON "ReporteProblema"("categoria");

-- AddForeignKey
ALTER TABLE "ReporteProblema" ADD CONSTRAINT "ReporteProblema_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
