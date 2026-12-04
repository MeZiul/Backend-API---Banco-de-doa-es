import { z } from "zod";

export const ordemFotosSchema = z.object({
    fotos: z.array(z.string().min(1)).min(1).max(5),
});
