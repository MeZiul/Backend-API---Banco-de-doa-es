// src/app.js
import dotenv from 'dotenv';
dotenv.config()

import express from 'express';
import routes from './routes/index.js';
import postmanDocs from './routes/postmanDocsRoutes.js';
import compression from 'compression';
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { ignorarLimite } from "./middlewares/rateLimiters.js";

import DbConnect from './config/DbConnect.js';
import { registerBetterAuthRoutes } from "./routes/betterAuthRoutes.js";
import errorHandler from './utils/helpers/errorHandler.js';
import logger from './utils/logger.js';
import CommonResponse from './utils/helpers/CommonResponse.js';
import { configureTrustProxy } from './config/trustProxy.js';
import { uploadsRoot } from './config/uploads.js';
import metricasMudanca from './middlewares/MetricasMudancaMiddleware.js';

const app = express();

// Deve ser configurado antes dos rate limiters para que req.ip represente o cliente.
configureTrustProxy(app);

// O Better Auth lê o IP deste cabeçalho, sempre regravado a partir de req.ip
// (que só confia no X-Forwarded-For quando a conexão vem do front).
app.use((req, _res, next) => {
    req.headers["x-doai-ip"] = req.ip ?? "";
    next();
});

// Conexão com o banco de dados.
DbConnect.conectar()
    .then(() => logger.info('Conexão com o banco de dados estabelecida com sucesso.'))
    // O DbConnect já registra o erro; aqui só encerra o processo.
    .catch(() => process.exit(1));

/* ───────────── Segurança ───────────── */
app.use(helmet());

app.use(
    cors({
        origin: process.env.FRONTEND_URL,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
        allowedHeaders: ["Content-Type", "Authorization"],
        credentials: true
    })
);

// Rate limit geral da API
const limiteApi = Number(process.env.API_RATE_LIMIT);

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    // Por visitante: ~5 req/s sustentados, folga para uma turma inteira no mesmo NAT.
    limit: Number.isSafeInteger(limiteApi) && limiteApi > 0 ? limiteApi : 5000,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: ignorarLimite,
    message: {
        message: "Muitas requisições. Tente novamente mais tarde."
    }
});

app.use(apiLimiter);

/* ───────────── 2.1 Bloqueio de indexação (SEO) ───────────── */
// Impede que buscadores indexem a API
app.use((req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
    next();
});

// Serve robots.txt na raiz da API
app.get('/robots.txt', (req, res) => {
    res.type('text/plain');
    res.send('User-agent: *\nDisallow: /\n');
});

app.use(compression());

// Avisa o dashboard em tempo real depois de cada escrita bem-sucedida (inclui o cadastro do Better Auth).
app.use(metricasMudanca);

// O handler do Better Auth deve receber o corpo bruto antes do parser JSON do Express.
registerBetterAuthRoutes(app);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));


// Deixa a pasta 'uploads' pública para a internet conseguir ver as imagens
app.use('/uploads', express.static(uploadsRoot, {
    setHeaders: (res, filePath) => {
        if (/\.(png|jpe?g|webp)$/i.test(filePath)) {
            res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        }
    }
}));


/* ───────────── 4. Rotas ───────────── */
app.use(postmanDocs);
routes(app);


/* ───────────── 5. 404 – rota não encontrada ───────────── */
app.use((req, res) => {
    return CommonResponse.error(
        res,
        404,
        'resourceNotFound',
        null,
        [{ message: 'Rota não encontrada.' }]
    );
});


app.use(errorHandler);

/* ───────────── 6. Eventos globais de erro não tratado ───────────── */
process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception thrown:', error);
});

/* ───────────── 7. Middleware central de erros ───────────── */
export default app;
