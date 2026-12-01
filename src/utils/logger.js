// src/utils/logger.js

import { createLogger, format, transports } from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import fs from 'fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

class Logger {
    constructor() {
        // Configurações iniciais
        this.logDirectory = path.resolve(process.cwd(), 'logs');

        // Refatoração da Linha 15
        if (process.env.LOG_MAX_SIZE_GB !== undefined) {
            this.logMaxSizeGB = parseFloat(process.env.LOG_MAX_SIZE_GB);
        } else {
            this.logMaxSizeGB = 1;
        }

        if (isNaN(this.logMaxSizeGB) || this.logMaxSizeGB <= 0) {
            throw new Error('LOG_MAX_SIZE_GB deve ser um número positivo');
        }

        this.maxLogSize = this.logMaxSizeGB * 1024 * 1024 * 1024;

        // Refatoração da Linha 22
        if (process.env.LOG_ENABLED !== undefined) {
            this.logEnabled = process.env.LOG_ENABLED === 'true';
        } else {
            this.logEnabled = true;
        }

        // Inicializa o logger
        this.logger = this.createLoggerInstance();

        // Configura os event listeners
        this.setupExceptionHandlers();

        // Inicia o intervalo de verificação de tamanho dos logs
        this.startLogSizeInterval();
    }

    createLoggerInstance() {
        const loggerTransports = [];
        if (this.logEnabled) {
            if (!fs.existsSync(this.logDirectory)) {
                fs.mkdirSync(this.logDirectory, { recursive: true });
            }

            loggerTransports.push(
                new transports.Console({
                    format: format.combine(format.colorize(), format.simple())
                }),
                new DailyRotateFile({
                    filename: path.join(this.logDirectory, 'error-%DATE%.log'),
                    datePattern: 'YYYY-MM-DD',
                    level: 'error',
                    maxFiles: '30d',
                }),
                new DailyRotateFile({
                    filename: path.join(this.logDirectory, 'combined-%DATE%.log'),
                    datePattern: 'YYYY-MM-DD',
                    maxFiles: '30d',
                }),
            );
        }

        return createLogger({
            silent: !this.logEnabled,
            level: process.env.LOG_LEVEL || 'info',
            format: format.combine(
                format.timestamp(),
                format.errors({ stack: true }),
                format.splat(),
                format.json()
            ),
            defaultMeta: { service: 'usuario-service' },
            transports: loggerTransports,
        });
    }

    async listarArquivos(directory) {
        let entradas;
        try {
            entradas = await fs.promises.readdir(directory, { withFileTypes: true });
        } catch (error) {
            if (error.code === "ENOENT") return [];
            throw error;
        }

        const arquivos = [];
        for (const entrada of entradas) {
            if (!entrada.isFile()) continue;
            const caminho = path.join(directory, entrada.name);
            try {
                const { size, mtimeMs } = await fs.promises.stat(caminho);
                arquivos.push({ caminho, size, mtimeMs });
            } catch (error) {
                if (error.code !== "ENOENT") throw error;
            }
        }
        return arquivos;
    }

    async getTotalLogSize(directory) {
        const arquivos = await this.listarArquivos(directory);
        return arquivos.reduce((total, arquivo) => total + arquivo.size, 0);
    }

    async ensureLogSizeLimit(directory, maxSizeInBytes) {
        const arquivos = await this.listarArquivos(directory);
        let total = arquivos.reduce((size, arquivo) => size + arquivo.size, 0);
        if (total <= maxSizeInBytes) return;

        arquivos.sort((a, b) => a.mtimeMs - b.mtimeMs);
        for (const arquivo of arquivos) {
            if (total <= maxSizeInBytes) break;
            try {
                await fs.promises.unlink(arquivo.caminho);
            } catch (error) {
                if (error.code !== "ENOENT") throw error;
            }
            total -= arquivo.size;
        }
    }

    setupExceptionHandlers() {
        if (this.logEnabled && !global.loggerListenersSet && process.env.NODE_ENV !== 'test') {
            process.on('uncaughtException', (err) => {
                this.logger.error('Uncaught Exception:', err);
                process.exit(1);
            });

            process.on('unhandledRejection', (reason, promise) => {
                this.logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
            });

            global.loggerListenersSet = true;
        }
    }

    startLogSizeInterval() {
        if (this.logEnabled && process.env.NODE_ENV !== 'test') {
            let verificando = false;
            this.logIntervalId = setInterval(async () => {
                if (verificando) return;
                verificando = true;
                try {
                    await this.ensureLogSizeLimit(this.logDirectory, this.maxLogSize);
                } catch (error) {
                    this.logger.warn("Falha ao limitar tamanho dos logs.", { erro: error.message });
                } finally {
                    verificando = false;
                }
            }, 60 * 1000);
        }
    }
}

const loggerInstance = new Logger();

export default loggerInstance.logger;
export const getTotalLogSize = loggerInstance.getTotalLogSize.bind(loggerInstance);
export const ensureLogSizeLimit = loggerInstance.ensureLogSizeLimit.bind(loggerInstance);
export const logIntervalId = loggerInstance.logIntervalId;
export const maxLogSize = loggerInstance.maxLogSize;
