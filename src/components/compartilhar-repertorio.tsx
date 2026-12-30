"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  BellOff,
  BellRing,
  Check,
  CircleCheck,
  Loader2,
  MessageCircle,
  Search,
  Send,
  Share2,
  UserRound,
  UserRoundX,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Aviso, type Mensagem } from "@/components/aviso";
import { useConfirmar } from "@/components/confirmacao";
import { Folha, type ControleDaFolha } from "@/components/folha";
import { QuemVe } from "@/components/quem-ve";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { avisarPessoas, type ResultadoDosAvisos } from "@/lib/avisos";
import { avisoDoCompartilhar, compartilharTexto } from "@/lib/compartilhar";
import { ENDERECO_NOVO } from "@/lib/endereco";
import { semAcento } from "@/lib/momentos";
import {
  avisarDaMudanca,
  compartilharRepertorio,
  daParaProcurar,
  juntarNomes,
  LIMITE_DA_BUSCA,
  LIMITE_DO_RECADO,
  mudarQuemVe,
  nomeDaPessoa,
  pessoasDoRepertorio,
  pessoasRecentes,
  procurarPessoas,
  quantasPessoas,
  textoDoAviso,
  tirarPessoa,
  type Pessoa,
  type PessoaDoRepertorio,
} from "@/lib/pessoas";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { cn } from "@/lib/utils";

type Repertorio = { id: string; nome: string };

/** O que acabou de ser compartilhado ou avisado. `avisos`: undefined enquanto as notificações saem; null = falhou. */
type Feito = { pessoas: Pessoa[]; recado: string; mudou: boolean; avisos: ResultadoDosAvisos | null | undefined };

const textoDoErro = (e: unknown) => (e instanceof Error ? e.message : "Não deu certo. Tente de novo.");
/** Numa linha: o recado vai na notificação e no cartão do repertório. */
const emUmaLinha = (texto: string) => texto.replace(/\s*\n\s*/g, " ").slice(0, LIMITE_DO_RECADO);

/**
 * "Compartilhar", no repertório de quem o montou (023): escolher as pessoas (pelo nome ou pelo e-mail inteiro; quem já
 * recebeu algum aparece sem procurar), com um recado, se quiser. Elas passam a vê-lo em Salvos, marcado como novo, e
 * quem ativou as notificações recebe uma; para as outras, "Avisar no WhatsApp" manda a mensagem com o link. Aqui também
 * se muda quem vê (todos, ou só as escolhidas), se tira o acesso de alguém e se avisa de uma mudança.
 *
 * Quem está marcado fica no lugar dele na lista (a folha não anda debaixo do dedo); o recado aparece depois dela, e o
 * pé, com o botão, fica baixo: com o teclado do celular aberto, sobra lugar para as pessoas. Sem ninguém marcado nem
 * achado, o botão do pé manda a lista dos cantos em texto, o que o "Compartilhar" fazia antes da 023.
 */
export function FolhaDoCompartilhar({
  repertorio,
  paraTodos,
  aoMudar,
  aoMandarLista,
  aoFechar,
}: {
  repertorio: Repertorio;
  paraTodos: boolean;
  /** Mudou quem vê: a tela de onde a folha abriu acompanha. */
  aoMudar: (quemVe: { paraTodos: boolean; pessoas: number }) => void;
  /** O texto com os cantos e os links do YouTube (lib/compartilhar.ts): a mensagem para a tela, ou null. */
  aoMandarLista: () => Promise<Mensagem | null>;
  aoFechar: () => void;
}) {
  const supabase = createSupabaseBrowser();
  const router = useRouter();
  const confirmar = useConfirmar();
  const { perfil } = useAuth();
  const id = useId();
  const folha = useRef<ControleDaFolha>(null);
  // Quem já vê (null enquanto carrega) e quem já recebeu outro repertório.
  const [jaVeem, setJaVeem] = useState<PessoaDoRepertorio[] | null>(null);
  const [recentes, setRecentes] = useState<Pessoa[]>([]);
  const [busca, setBusca] = useState("");
  const [achadas, setAchadas] = useState<{ busca: string; pessoas: Pessoa[] } | null>(null);
  const [erroDaBusca, setErroDaBusca] = useState<{ busca: string; texto: string } | null>(null);
  // As marcadas; e as achadas na busca que já foram marcadas: continuam na lista sem a busca, mesmo desmarcadas.
  const [marcadas, setMarcadas] = useState<Pessoa[]>([]);
  const [daBusca, setDaBusca] = useState<Pessoa[]>([]);
  const [recado, setRecado] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const [avisandoMudanca, setAvisandoMudanca] = useState(false);
  const [feito, setFeito] = useState<Feito | null>(null);

  useEffect(() => {
    let vale = true;
    pessoasDoRepertorio(supabase, repertorio.id).then(
      (pessoas) => vale && setJaVeem(pessoas),
      (e: unknown) => {
        if (!vale) return;
        setJaVeem([]);
        setMensagem({ tipo: "erro", texto: textoDoErro(e) });
      }
    );
    // Sem as recentes, fica a busca.
    pessoasRecentes(supabase).then(
      (pessoas) => vale && setRecentes(pessoas),
      () => {}
    );
    return () => {
      vale = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repertorio.id]);

  /* a busca, depois de uma pausa; a resposta de uma busca anterior não conta */
  const termo = busca.trim();
  const procura = daParaProcurar(termo);
  useEffect(() => {
    if (!daParaProcurar(termo)) return;
    let vale = true;
    const espera = setTimeout(() => {
      procurarPessoas(supabase, termo).then(
        (pessoas) => {
          if (!vale) return;
          // Achada pelo e-mail e sem nome na conta: o e-mail escrito diz quem é.
          const comNome = pessoas.map((p) => (termo.includes("@") ? { ...p, nome: p.nome?.trim() || termo } : p));
          setAchadas({ busca: termo, pessoas: comNome });
        },
        (e: unknown) => vale && setErroDaBusca({ busca: termo, texto: textoDoErro(e) })
      );
    }, 300);
    return () => {
      vale = false;
      clearTimeout(espera);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termo]);
  const falhou = procura && erroDaBusca?.busca === termo ? erroDaBusca.texto : null;
  const procurando = procura && achadas?.busca !== termo && !falhou;

  const jaVe = (p: Pessoa) => Boolean(jaVeem?.some((v) => v.id === p.id));
  const marcada = (p: Pessoa) => marcadas.some((m) => m.id === p.id);
  const semBusca = [...daBusca, ...recentes.filter((r) => !daBusca.some((p) => p.id === r.id))].filter((p) => !jaVe(p));
  // As da busca anterior ficam até as novas chegarem (a lista não pisca); se a busca falhar, saem.
  const resultado = procura && !falhou ? (achadas?.pessoas ?? []) : [];
  const nomesIguais = new Set(resultado.map((p) => semAcento(nomeDaPessoa(p.nome)))).size < resultado.length;

  function alternar(p: Pessoa) {
    setMensagem(null);
    // O iPhone deixa o teclado aberto quando se toca num botão: escolhida a pessoa, ele cobriria o recado.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    if (marcada(p)) {
      setMarcadas((antes) => antes.filter((m) => m.id !== p.id));
      return;
    }
    setMarcadas((antes) => [...antes, p]);
    if (procura) setDaBusca((antes) => (antes.some((x) => x.id === p.id) ? antes : [p, ...antes]));
  }

  async function compartilhar() {
    setMensagem(null);
    setOcupado(true);
    try {
      const ids = await compartilharRepertorio(
        supabase,
        repertorio.id,
        marcadas.map((p) => p.id),
        recado
      );
      const novas = marcadas.filter((p) => ids.includes(p.id));
      if (novas.length === 0)
        throw new Error("Não deu para compartilhar: a conta dessas pessoas pode ter sido desativada.");
      setFeito({ pessoas: novas, recado, mudou: false, avisos: undefined });
      aoMudar({ paraTodos, pessoas: (jaVeem?.length ?? 0) + novas.length });
      const avisos = await avisarPessoas(repertorio.id, ids);
      setFeito((f) => f && { ...f, avisos });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: textoDoErro(e) });
    } finally {
      setOcupado(false);
    }
  }

  async function trocarQuemVe(todos: boolean) {
    setMensagem(null);
    setOcupado(true);
    try {
      await mudarQuemVe(supabase, repertorio.id, todos);
      aoMudar({ paraTodos: todos, pessoas: jaVeem?.length ?? 0 });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: textoDoErro(e) });
    } finally {
      setOcupado(false);
    }
  }

  async function tirar(p: PessoaDoRepertorio) {
    const nome = <strong className="font-semibold text-foreground">{nomeDaPessoa(p.nome)}</strong>;
    const ok = await confirmar({
      titulo: "Tirar o acesso?",
      texto: paraTodos ? (
        <>
          {nome} sai da lista de quem é avisado, mas continua vendo este repertório, que está em &ldquo;Todos&rdquo;.
        </>
      ) : (
        <>{nome} deixa de ver este repertório.</>
      ),
      acao: "Tirar",
      perigo: true,
    });
    if (!ok) return;
    setMensagem(null);
    try {
      await tirarPessoa(supabase, repertorio.id, p.id);
      const ficam = (jaVeem ?? []).filter((v) => v.id !== p.id);
      setJaVeem(ficam);
      aoMudar({ paraTodos, pessoas: ficam.length });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: textoDoErro(e) });
    }
  }

  async function mandarLista() {
    setMensagem(null);
    setMensagem(await aoMandarLista());
  }

  const escolher = (
    <>
      {perfil && !perfil.nome?.trim() && (
        <div className="mb-4 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Sua conta está sem nome: quem receber não vai saber de quem é o repertório.
          <Button
            variant="outline"
            className="mt-2 h-11 w-full"
            onClick={() => folha.current?.sair(() => router.push("/conta"))}
          >
            Escrever o meu nome
          </Button>
        </div>
      )}

      <label htmlFor={id} className="text-sm font-medium">
        Com quem?
      </label>
      <div className="relative mt-1.5">
        <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden />
        <Input
          id={id}
          data-foco=""
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          placeholder="Nome ou e-mail"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={200}
          className="h-11 pl-9 pr-11 text-base"
        />
        {procurando ? (
          <Loader2 className="absolute right-3.5 top-3.5 h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
        ) : (
          busca && (
            <button
              type="button"
              onClick={() => setBusca("")}
              aria-label="Limpar a busca"
              className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {procura ? (
        <div className="mt-2">
          <p role="status" className="sr-only">
            {achadas?.busca === termo && quantasAchadas(resultado.length)}
          </p>
          <Lista pessoas={resultado} marcada={marcada} jaVe={jaVe} aoTocar={alternar} />
          {falhou ? (
            <Dica>{falhou}</Dica>
          ) : achadas?.busca === termo && resultado.length === 0 ? (
            <Dica>
              {termo.includes("@")
                ? `Ninguém entrou no app com este e-mail. Peça para a pessoa entrar uma vez em ${ENDERECO_NOVO}.`
                : "Ninguém com este nome. A pessoa precisa já ter entrado no app, e o nome dela pode estar diferente: tente pelo e-mail inteiro."}
            </Dica>
          ) : resultado.length === LIMITE_DA_BUSCA ? (
            <Dica>Estas são as primeiras. Escreva mais do nome para achar outras.</Dica>
          ) : nomesIguais ? (
            <Dica>Há nomes iguais. Para ter certeza de quem é, procure pelo e-mail inteiro.</Dica>
          ) : null}
        </div>
      ) : (
        <div className="mt-2">
          {termo.length > 0 || semBusca.length === 0 ? (
            <Dica>
              {termo.includes("@")
                ? "Escreva o e-mail inteiro."
                : "Escreva 3 letras ou mais do nome, ou o e-mail inteiro. A pessoa precisa já ter entrado no app."}
            </Dica>
          ) : (
            <>
              <p className="px-1 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {daBusca.length > 0 ? "Pessoas" : "Quem já recebeu um repertório seu"}
              </p>
              <Lista pessoas={semBusca} marcada={marcada} jaVe={jaVe} aoTocar={alternar} />
            </>
          )}
        </div>
      )}

      {marcadas.length > 0 && (
        <div className="mt-4">
          <CampoDoRecado
            rotulo="Recado (opcional)"
            exemplo="É para o ensaio de quinta"
            linhas={1}
            valor={recado}
            aoMudar={setRecado}
          />
        </div>
      )}

      <section aria-labelledby={`${id}-quem`} className="mt-6 border-t pt-4">
        <h3 id={`${id}-quem`} className="mb-2 text-sm font-medium">
          Quem vê
        </h3>
        <QuemVe comPessoas paraTodos={paraTodos} desabilitado={ocupado} aoMudar={(todos) => void trocarQuemVe(todos)} />
        {jaVeem === null ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Vendo com quem já foi compartilhado...
          </p>
        ) : (
          jaVeem.length > 0 && (
            <>
              <ul className="mt-3 divide-y rounded-xl border">
                {jaVeem.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-1.5 pl-3 pr-1">
                    <Inicial nome={p.nome} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{nomeDaPessoa(p.nome)}</span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        {p.com_aviso ? (
                          <BellRing className="h-3 w-3 shrink-0" aria-hidden />
                        ) : (
                          <BellOff className="h-3 w-3 shrink-0" aria-hidden />
                        )}
                        {p.com_aviso ? "Recebe as notificações" : "Ainda não ativou as notificações"}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void tirar(p)}
                      aria-label={`Tirar o acesso de ${nomeDaPessoa(p.nome)}`}
                      title="Tirar o acesso"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                      <UserRoundX className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
              <Button variant="outline" className="mt-3 h-11 w-full" onClick={() => setAvisandoMudanca(true)}>
                <BellRing />
                Avisar de uma mudança
              </Button>
            </>
          )
        )}
      </section>
    </>
  );
  // Com alguém achado para marcar, o pé sai: a lista é o que importa.
  const semNinguem = marcadas.length === 0 && resultado.length === 0;
  const enviar = (marcadas.length > 0 || semNinguem || mensagem) && (
    <>
      <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} />
      {marcadas.length > 0 && (
        <>
          <p className="line-clamp-2 text-sm">
            <span className="text-muted-foreground">Para </span>
            <strong className="font-semibold">{juntarNomes(marcadas, 99)}</strong>
          </p>
          <Button size="lg" className="w-full px-4" disabled={ocupado} onClick={() => void compartilhar()}>
            {ocupado ? <Loader2 className="animate-spin" /> : <Send />}
            Compartilhar com {quantasPessoas(marcadas.length)}
          </Button>
        </>
      )}
      {semNinguem && (
        <>
          <Button size="lg" variant="outline" className="w-full px-4" onClick={() => void mandarLista()}>
            <Share2 />
            Mandar a lista dos cantos
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Em texto, com os links para ouvir, para quem não usa o app
          </p>
        </>
      )}
    </>
  );

  return (
    <>
      {/* A mesma folha, antes e depois: ela não fecha nem perde o foco ao mostrar o que aconteceu. */}
      <Folha
        ref={folha}
        marca="compartilharAberto"
        alta={!feito}
        sobre={feito ? repertorio.nome : "Compartilhar"}
        titulo={feito ? "Compartilhado" : repertorio.nome}
        aoFechar={aoFechar}
        rodape={
          feito ? (
            <BotoesDoFeito repertorio={repertorio} feito={feito} aoSair={() => folha.current?.sair()} />
          ) : (
            enviar
          )
        }
      >
        {feito ? <ResultadoDoAviso feito={feito} /> : escolher}
      </Folha>

      {avisandoMudanca && jaVeem && (
        <FolhaDaMudanca repertorio={repertorio} pessoas={jaVeem} aoFechar={() => setAvisandoMudanca(false)} />
      )}
    </>
  );
}

const quantasAchadas = (n: number) =>
  n === 0 ? "Ninguém encontrado" : `${quantasPessoas(n)} ${n === 1 ? "encontrada" : "encontradas"}`;

/**
 * "Avisar as 3 pessoas" (depois de salvar uma mudança, ou pela folha do "Compartilhar"): o repertório volta a aparecer
 * em Salvos como alterado, com o recado, e a notificação sai para quem a ativou. Nada avisa sozinho.
 */
export function FolhaDaMudanca({
  repertorio,
  pessoas,
  aoFechar,
  aoAvisar,
}: {
  repertorio: Repertorio;
  /** Quem recebeu o repertório (ao menos uma). */
  pessoas: Pessoa[];
  aoFechar: () => void;
  /** Avisou: a tela de onde a folha abriu não oferece de novo. */
  aoAvisar?: () => void;
}) {
  const folha = useRef<ControleDaFolha>(null);
  const [recado, setRecado] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const [feito, setFeito] = useState<Feito | null>(null);

  async function avisar() {
    setMensagem(null);
    setOcupado(true);
    try {
      const ids = await avisarDaMudanca(createSupabaseBrowser(), repertorio.id, recado);
      const avisadas = pessoas.filter((p) => ids.includes(p.id));
      if (avisadas.length === 0) throw new Error("Este repertório não está mais compartilhado com ninguém.");
      setFeito({ pessoas: avisadas, recado, mudou: true, avisos: undefined });
      aoAvisar?.();
      const avisos = await avisarPessoas(repertorio.id, ids);
      setFeito((f) => f && { ...f, avisos });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: textoDoErro(e) });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Folha
      ref={folha}
      marca="mudancaAberta"
      sobre={repertorio.nome}
      titulo={feito ? "Aviso dado" : "Avisar da mudança"}
      aoFechar={aoFechar}
      rodape={
        feito ? (
          <BotoesDoFeito repertorio={repertorio} feito={feito} aoSair={() => folha.current?.sair()} />
        ) : (
          <>
            <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} />
            <Button size="lg" className="w-full px-4" disabled={ocupado} onClick={() => void avisar()}>
              {ocupado ? <Loader2 className="animate-spin" /> : <BellRing />}
              <span className="truncate">
                Avisar {pessoas.length === 1 ? nomeDaPessoa(pessoas[0].nome) : `as ${quantasPessoas(pessoas.length)}`}
              </span>
            </Button>
          </>
        )
      }
    >
      {feito ? (
        <ResultadoDoAviso feito={feito} />
      ) : (
        <div className="space-y-4">
          <CampoDoRecado
            foco
            rotulo="O que mudou? (opcional)"
            exemplo="Troquei o canto final"
            linhas={2}
            valor={recado}
            aoMudar={setRecado}
          />
          <p className="text-sm text-muted-foreground">
            O repertório volta a aparecer em Salvos, como alterado, para{" "}
            <strong className="font-semibold text-foreground">{juntarNomes(pessoas, 99)}</strong>. Quem ativou as
            notificações recebe uma.
          </p>
        </div>
      )}
    </Folha>
  );
}

/** Quem já vê o repertório (ou a mudança), e para quem a notificação saiu. */
function ResultadoDoAviso({ feito }: { feito: Feito }) {
  const { pessoas, mudou, avisos } = feito;
  const resumo = useRef<HTMLDivElement>(null);
  /* O foco vem para o que aconteceu (o botão que o tinha saiu da tela). */
  useEffect(() => resumo.current?.focus({ preventScroll: true }), []);
  const nomes = <strong className="font-semibold">{juntarNomes(pessoas, 99)}</strong>;
  const { avisadas, naoSaiu, sem } = porSituacao(feito);
  return (
    <div className="space-y-3">
      <div ref={resumo} tabIndex={-1} className="flex items-start gap-3 outline-none">
        <span
          aria-hidden
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400"
        >
          <CircleCheck className="h-6 w-6" />
        </span>
        <p className="min-w-0 flex-1 pt-2 text-sm leading-relaxed">
          {mudou ? (
            <>O repertório aparece em Salvos, como alterado, para {nomes}.</>
          ) : (
            <>
              {nomes} já {pessoas.length === 1 ? "vê" : "veem"} o repertório em Salvos, marcado como novo.
            </>
          )}
        </p>
      </div>
      <div role="status" className="space-y-2">
        {avisos === undefined ? (
          <Situacao icone={<Loader2 className="animate-spin" />}>Mandando as notificações...</Situacao>
        ) : avisos === null ? (
          <Situacao alerta icone={<BellOff />}>
            As notificações não saíram agora. Avise no WhatsApp.
          </Situacao>
        ) : (
          <>
            {avisadas.length > 0 && (
              <Situacao icone={<BellRing />}>Notificação enviada para {juntarNomes(avisadas, 99)}.</Situacao>
            )}
            {naoSaiu.length > 0 && (
              <Situacao alerta icone={<BellOff />}>
                A notificação não saiu para {juntarNomes(naoSaiu, 99)}. Avise no WhatsApp.
              </Situacao>
            )}
            {sem.length > 0 && (
              <Situacao alerta icone={<BellOff />}>
                {juntarNomes(sem, 99)} ainda não {sem.length === 1 ? "ativou" : "ativaram"} as notificações. Avise no
                WhatsApp.
              </Situacao>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** As pessoas pelo que aconteceu com a notificação de cada uma. */
function porSituacao({ pessoas, avisos }: Feito) {
  const avisadas = pessoas.filter((p) => avisos?.avisadas.includes(p.id));
  const naoSaiu = pessoas.filter((p) => avisos?.naoSaiu.includes(p.id));
  const sem = avisos ? pessoas.filter((p) => !avisadas.includes(p) && !naoSaiu.includes(p)) : [];
  return { avisadas, naoSaiu, sem };
}

/** "Avisar no WhatsApp" (o principal, quando alguém ficou sem a notificação) e "Pronto". */
function BotoesDoFeito({ repertorio, feito, aoSair }: { repertorio: Repertorio; feito: Feito; aoSair: () => void }) {
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const { naoSaiu, sem } = porSituacao(feito);
  const faltou = feito.avisos === null || naoSaiu.length > 0 || sem.length > 0;

  async function avisar() {
    setMensagem(null);
    const texto = textoDoAviso({
      repertorio,
      mudou: feito.mudou,
      recado: feito.recado,
      pessoas: feito.pessoas.length,
    });
    setMensagem(avisoDoCompartilhar(await compartilharTexto(repertorio.nome, texto)));
  }

  return (
    <>
      <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} />
      <div className="flex gap-2">
        <Button size="lg" variant={faltou ? "default" : "outline"} className="flex-1 px-3" onClick={() => void avisar()}>
          <MessageCircle />
          Avisar no WhatsApp
        </Button>
        <Button size="lg" variant={faltou ? "outline" : "default"} className="px-6" onClick={aoSair}>
          Pronto
        </Button>
      </div>
    </>
  );
}

function Situacao({ icone, alerta = false, children }: { icone: ReactNode; alerta?: boolean; children: ReactNode }) {
  return (
    <p
      className={cn(
        "flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-sm [&_svg]:mt-0.5 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0",
        alerta
          ? "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
          : "bg-secondary text-secondary-foreground"
      )}
    >
      {icone}
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}

function CampoDoRecado({
  rotulo,
  exemplo,
  linhas,
  valor,
  aoMudar,
  foco = false,
}: {
  rotulo: string;
  exemplo: string;
  linhas: number;
  valor: string;
  aoMudar: (texto: string) => void;
  foco?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {rotulo}
        </label>
        <span className="text-xs tabular-nums text-muted-foreground">
          {valor.length}/{LIMITE_DO_RECADO}
        </span>
      </div>
      <Textarea
        id={id}
        rows={linhas}
        data-foco={foco ? "" : undefined}
        value={valor}
        maxLength={LIMITE_DO_RECADO}
        placeholder={exemplo}
        onChange={(e) => aoMudar(emUmaLinha(e.target.value))}
        className="max-h-24 min-h-11 resize-none text-base [field-sizing:content]"
      />
    </div>
  );
}

function Dica({ children }: { children: ReactNode }) {
  return <p className="px-1 py-1.5 text-sm text-muted-foreground">{children}</p>;
}

/** A inicial da pessoa, como na Conta. */
function Inicial({ nome }: { nome: string | null }) {
  const inicial = nome?.trim()[0]?.toUpperCase();
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground"
    >
      {inicial ?? <UserRound className="h-4 w-4" />}
    </span>
  );
}

/** As pessoas para marcar; quem já vê o repertório aparece sem a marca. */
function Lista({
  pessoas,
  marcada,
  jaVe,
  aoTocar,
}: {
  pessoas: Pessoa[];
  marcada: (p: Pessoa) => boolean;
  jaVe: (p: Pessoa) => boolean;
  aoTocar: (p: Pessoa) => void;
}) {
  if (pessoas.length === 0) return null;
  return (
    <ul>
      {pessoas.map((p) => {
        const nome = <span className="min-w-0 flex-1 truncate text-sm font-medium">{nomeDaPessoa(p.nome)}</span>;
        if (jaVe(p))
          return (
            <li key={p.id} className="flex min-h-12 items-center gap-3 px-1 py-1.5 text-muted-foreground">
              <Inicial nome={p.nome} />
              {nome}
              <span className="shrink-0 text-xs">Já vê</span>
            </li>
          );
        const sim = marcada(p);
        return (
          <li key={p.id}>
            <button
              type="button"
              role="checkbox"
              aria-checked={sim}
              onClick={() => aoTocar(p)}
              className="flex min-h-12 w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-accent/60"
            >
              <Inicial nome={p.nome} />
              {nome}
              <span
                aria-hidden
                className={cn(
                  "mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                  sim ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50"
                )}
              >
                {sim && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
