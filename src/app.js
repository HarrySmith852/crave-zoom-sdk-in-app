import cors from "cors";
import express from "express";
import authRoutes from "./routes/authRoutes.js";
import callRoutes from "./routes/callRoutes.js";

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  }),
);
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.status(200).json({ message: "API is running" });
});

app.use("/api/auth", authRoutes);
app.use("/api/calls", callRoutes);

export default app;
