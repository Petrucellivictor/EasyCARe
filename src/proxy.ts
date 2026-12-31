import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { buildCsp } from "@/lib/csp";
import { isAuthOutage, PATH_HEADER } from "@/lib/session-ended";

const IMAGE = /\.(?:svg|png|jpg|jpeg|gif|webp|ico)$/;

/** O redirecionamento leva junto os cookies da sessão que acabou de ser renovada. */
function keepCookies(from: NextResponse, to: NextResponse) {
  for (const c of from.cookies.getAll()) to.cookies.set(c);
  return to;
}

/**
 * Define a política de conteúdo, renova a sessão do Supabase a cada navegação e faz o redirecionamento
 * otimista de rotas protegidas. A autorização real acontece no servidor
 * (getContext + RLS), não aqui.
 */
export async function proxy(request: NextRequest) {
  const csp = buildCsp(btoa(crypto.randomUUID()), {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL, https: process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ?? false, dev: process.env.NODE_ENV === "development",
  });
  request.headers.set("Content-Security-Policy", csp); // é daqui que o Next tira o nonce dos scripts
  request.headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search); // para voltar à mesma página depois de entrar
  // Arquivo de imagem: só a política, para a página de "não encontrado" também tê-la. Não precisa de sessão.
  const response = IMAGE.test(request.nextUrl.pathname) ? NextResponse.next({ request }) : await session(request);
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

async function session(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  // Server action chamada pela tela passa mesmo sem sessão: quem recusa é a própria ação, com mensagem, sem apagar o formulário.
  const isAction = request.method === "POST" && request.headers.has("next-action");
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        // Sessão que não renovou: apagar o cookie na resposta de uma action faria o Next redesenhar a página. Fica para a próxima navegação.
        if (isAction && cookiesToSet.every((c) => !c.value)) return;
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  const { data, error } = await supabase.auth.getClaims();
  if (isAuthOutage(error)) return response; // a página confere de novo e mostra a falha, sem mandar entrar
  const isProtected = request.nextUrl.pathname.startsWith("/app") || request.nextUrl.pathname.startsWith("/admin");
  if (isProtected && !data?.claims && !isAction) {
    const login = request.nextUrl.clone();
    login.pathname = "/entrar";
    login.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`;
    return keepCookies(response, NextResponse.redirect(login));
  }
  // Duas etapas pendentes: primeira camada. getContext e o RLS conferem de novo.
  // Só na navegação: em envios de formulário, quem redireciona é a própria ação.
  if (isProtected && data?.claims.aal !== "aal2" && (request.method === "GET" || request.method === "HEAD")) {
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user?.factors?.some((f) => f.status === "verified")) {
      const mfa = request.nextUrl.clone();
      mfa.pathname = "/entrar/mfa";
      mfa.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`;
      return keepCookies(response, NextResponse.redirect(mfa));
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!api/v1/|_next/static|_next/image|favicon.ico|sw.js).*)"],
};
