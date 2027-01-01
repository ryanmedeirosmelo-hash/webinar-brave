import { supabaseAdmin } from "@/lib/supabase/server";
import { ApiError, type VslDeps, type VslPlayerRow } from "./contract";

/** Acesso ao banco usado pela API e pelo painel, para os dois mostrarem os mesmos números. */
export function vslDeps(): VslDeps {
  const db = supabaseAdmin();
  const fail = (code: string | undefined): never => {
    if (code === "57014") {
      throw new ApiError(504, {
        error: "This query took too long to run. Please narrow the date range or filters and try again.", code: 159,
      });
    }
    throw new Error(`VSL: falha no banco (${code ?? "sem código"})`);
  };
  return {
    async players() {
      const out: VslPlayerRow[] = [];
      // A API do Supabase entrega no máximo 1.000 linhas por chamada.
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from("vsl_players").select("id,name,pitch_time,duration,created_at")
          .is("archived_at", null).order("created_at", { ascending: false }).order("id").range(from, from + 999);
        if (error) return fail(error.code);
        out.push(...(data as VslPlayerRow[]));
        if (data.length < 1000) return out;
      }
    },
    async rpc(name, args) {
      const { data, error } = await db.rpc(name, args);
      return error ? fail(error.code) : data;
    },
  };
}
