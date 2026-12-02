import { redirect } from "next/navigation";

/** O cadastro mudou para /musicas/nova (o mesmo formulário da edição); o endereço antigo continua valendo. */
export default function CadastroMusicaPage() {
  redirect("/musicas/nova");
}
