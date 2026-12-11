import "./env.js";
import mysql from "mysql2/promise";

const useSsl =
    process.env.DB_SSL === "true" ||
    (process.env.DB_HOST &&
        process.env.DB_HOST !== "localhost" &&
        process.env.DB_HOST !== "127.0.0.1");

const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT) || 3306,

    ssl: useSsl ? { minVersion: "TLSv1.2", rejectUnauthorized: true } : undefined,

    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000
});

const connectDB = async () => {
    try {
        const connection = await db.getConnection();
        console.log("MySQL Database Connected Successfully!");
        connection.release();

        // Pre-warm pooled connections in the background so concurrent dashboard loads avoid TLS handshake stalls
        Promise.all(
            Array.from({ length: 6 }, () =>
                db.getConnection().then((c) => {
                    c.release();
                })
            )
        ).catch(() => {});
    } catch (error) {
        console.error("MySQL Connection Failed:", error.message);
        process.exit(1);
    }
};

export { db, connectDB };
