import type { AgentKey } from '../../../../shared/office';
import { statusText, useOffice, type OfficeAgent } from '@/lib/office';
import { timeLabel } from '@/lib/utils';
import { Empty, ListHeading, ListRow } from '../Sidebar';
import { Who } from './bits';

/** Lista da aba Escritório virtual: quem precisa de você primeiro, depois quem trabalha e os livres. */
export function OfficeList({ match, ativo, onSelect }: { match: (...xs: (string | undefined)[]) => boolean; ativo?: AgentKey; onSelect: (k: AgentKey) => void }) {
  const { agentes, config } = useOffice();
  const lista = agentes.filter((a) => match(a.nome, a.titulo, a.equipe?.nome));
  const grupos: [string, OfficeAgent[]][] = [
    ['Precisam de você', lista.filter((a) => a.live.espera)],
    ['Responderam', lista.filter((a) => a.respondeu && !a.live.espera && a.live.estado !== 'trabalhando')],
    ['Trabalhando', lista.filter((a) => a.live.estado === 'trabalhando' && !a.live.espera)],
    ['Livres', lista.filter((a) => (a.live.estado === 'livre' || a.live.estado === 'falhou') && !a.live.espera && !a.respondeu)],
  ];
  return (
    <>
      {config && !agentes.length && <Empty>Nenhum agente ainda. Crie um na aba Agentes e ele ganha uma mesa aqui.</Empty>}
      {grupos.map(([titulo, as]) => as.length > 0 && (
        <section key={titulo}>
          <ListHeading>{titulo} · {as.length}</ListHeading>
          {as.map((a) => <ListRow key={a.chave} active={ativo === a.chave} onClick={() => onSelect(a.chave)} busy={a.live.estado === 'trabalhando'} avatar={<Who a={a} size={44} vivo={a.live.estado !== 'trabalhando' && a.live.humor !== 'dormindo'} />} title={a.titulo} tag={a.equipe?.nome} time={a.live.ultimaAtividade ? timeLabel(a.live.ultimaAtividade) : undefined} preview={a.respondeu && !a.live.espera && a.live.estado !== 'trabalhando' ? 'Respondeu. Clique para ler' : statusText(a)} />)}
        </section>
      ))}
    </>
  );
}
