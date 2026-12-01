import "dotenv/config";
import DbConnect from "./src/config/DbConnect.js";
import imagemItemService from "./src/services/ImagemItemService.js";
import { iniciarReprocessamentoDeObjetos } from "./src/services/RemocaoObjetoService.js";
import app from "./src/app.js";
import { verificarTodasParidades } from "./src/utils/verificarParidadeSchemas.js";

const port = process.env.APP_PORT || 7340;

const s3 = imagemItemService._getS3();
verificarTodasParidades();

try {
    await DbConnect.conectar();
} catch {
    process.exit(1);
}

app.listen(port, '0.0.0.0', (err) => {
    if(err) {
        console.error("Erro ao iniciar o servidor:", err);
        process.exit(1);
    }
    iniciarReprocessamentoDeObjetos(s3);
    console.log(`Servidor escutando em http://0.0.0.0:${port} (acessível na rede local)`)
})