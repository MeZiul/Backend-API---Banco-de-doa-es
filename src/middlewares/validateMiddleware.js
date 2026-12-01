import CommonResponse from "../utils/helpers/CommonResponse.js";
import { ZodError } from "zod-v3";

export const validate = (schema, source = 'body') => (req, res, next) => {
    try {
        const validatedData = schema.parse(req[source]);
        if (source === "query") {
            Object.defineProperty(req, "query", { value: validatedData, configurable: true, enumerable: true, writable: true });
        } else {
            req[source] = validatedData;
        }

        next();
    } catch (error) {
        if (!(error instanceof ZodError)) {
            return next(error);
        }

        const validationErrors = error.issues.map(err => ({
            campo: err.path.join('.'),
            mensagem: err.message
        }));

        return CommonResponse.error(
            res,
            400,
            "validation_error",
            null,
            validationErrors,
            "Erro de validação nos dados enviados."
        );
    }
};
