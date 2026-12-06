import type { Alert, PathCheck, RemovalSummary, Token, TokenSpec } from "@/lib/types";
import { invoke } from "./client";

export const TokensAPI = {
  list: () => invoke<Token[]>("tokens_list"),
  get: (id: string) => invoke<Token>("tokens_get", { id }),
  checkPath: (path: string) => invoke<PathCheck>("tokens_check_path", { path }),
  create: (spec: TokenSpec) => invoke<Token>("tokens_create", { spec }),
  delete: (id: string, removeFile: boolean) => invoke<RemovalSummary>("tokens_delete", { id, removeFile }),
  deleteMany: (ids: string[], removeFiles: boolean) => invoke<RemovalSummary>("tokens_delete_many", { ids, removeFiles }),
  testTrigger: (id: string) => invoke<Alert>("tokens_test_trigger", { id }),
};
