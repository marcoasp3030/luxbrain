// Cor do avatar por nível comercial — usada em qualquer tela que liste
// agentes (Publicar agentes, AI Store) pra que todo agente Assistente,
// Analista ou Especialista tenha o mesmo fundo de avatar, reconhecível de
// cara. Mesmo código de cor dos badges .agentes-level-*/.store-tier-*
// (roxo/dourado/sage) — só que sólido, pra funcionar como fundo com
// iniciais/imagem em branco por cima.
export type NivelComercial = 'Assistente' | 'Analista' | 'Especialista'

const LEVEL_AVATAR_COLORS: Record<NivelComercial, string> = {
  Assistente: '#5d4a7e',
  Analista: '#8a6d24',
  Especialista: '#4f7a63',
}

export function getLevelAvatarColor(nivel: string | null | undefined): string {
  return LEVEL_AVATAR_COLORS[(nivel as NivelComercial) ?? 'Assistente'] ?? LEVEL_AVATAR_COLORS.Assistente
}
