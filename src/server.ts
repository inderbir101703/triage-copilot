import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { triageRouter } from "./routes/triage";

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use("/api", triageRouter);

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

const PORT = process.env.PORT ?? 3000;
app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});