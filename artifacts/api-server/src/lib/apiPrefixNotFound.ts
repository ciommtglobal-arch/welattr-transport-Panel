import type { RequestHandler } from "express";

export const apiPrefixNotFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "API route not found." });
};
