import { Component, type ReactNode } from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { Button } from './button';

/** Um erro ao desenhar fica nesta área, com um aviso: sem isto o React desmonta o app inteiro e a janela fica preta. `chave`: mudou, tenta de novo. */
export class TelaSegura extends Component<{ chave?: string; children: ReactNode }, { erro?: Error }> {
  override state: { erro?: Error } = {};
  static getDerivedStateFromError(erro: unknown): { erro: Error } { return { erro: erro instanceof Error ? erro : new Error(String(erro)) }; }
  override componentDidUpdate(antes: { chave?: string }): void { if (this.state.erro && antes.chave !== this.props.chave) this.setState({ erro: undefined }); }
  override render(): ReactNode {
    const { erro } = this.state;
    if (!erro) return this.props.children;
    return (
      <div role="alert" className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <TriangleAlert className="size-7 text-warning" />
        <h2 className="text-md font-semibold">Esta tela teve um erro</h2>
        <p className="max-w-[460px] text-sm text-text-muted">O que estava rodando continua. Tente de novo ou abra outra aba.</p>
        <p className="selectable max-w-[560px] break-words font-mono text-xs text-text-muted">{erro.message}</p>
        <Button variant="light" onClick={() => this.setState({ erro: undefined })}><RotateCcw />Tentar de novo</Button>
      </div>
    );
  }
}
