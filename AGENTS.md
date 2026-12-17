# AGENTS — Retigráfico Roçada (leia antes de mudar o código)

App de campo (PWA) para automatizar o retigráfico semanal de roçada nas rodovias da Motiva.
O celular fica no suporte do para-brisa, captura um quadro a cada 20 m com GPS e envia sozinho
quando há sinal. O painel do escritório amarra cada foto ao km real pelos marcos do KMZ da
unidade e gera o retigráfico no formato da planilha oficial (blocos de 500 m por linha de canteiro).

**App publicado:** https://danielsmitoso.github.io/retigrafico-rocada/

## Fluxo

1. **Início** → dados do trecho (rodovia, sentido, lado) → *Iniciar coleta*.
2. **Captura** → nada a fazer além de *Encerrar*. Alertas só aparecem quando há problema.
3. **Painel** → sessão com mapa, marcos de km, fotos e blocos de 100/500 m.
4. **Retigráfico da semana** → matriz por rodovia × linha × 500 m e exportação Excel (abas ROÇADA, RESUMO, DADOS).

## Regras do negócio (não alterar sem validação)

- Níveis só como **1 Verde / 2 Amarelo / 3 Vermelho**. **Nunca exibir centímetros** em tela, CSV ou planilha.
- Faixa lateral avaliada: 4 m a partir do início do verde (após pavimento/canaleta). Canteiro central: inteiro.
- Moitas em **mais de 50%** dos quadros do bloco → Vermelho; moitas presentes, mas ≤ 50% → no mínimo Amarelo.
- Bloco percorrido sem leitura aparece como “?” (nunca como Verde).
- Pé de barreira é **capina**, não roçada.

## Desenvolvimento

```bash
npm install
npm run dev        # http://localhost:5173/retigrafico-rocada/
npm test           # regras, calibração, marcos de km e retigráfico
npm run build
```

- Rotas por `#` (funciona no GitHub Pages e offline).
- Backend: Lovable Cloud (Supabase) — tabelas `sessoes`, `quadros`, `trechos` e bucket `quadros`.
  As migrações estão em `supabase/migrations/` para recriar o banco em outro Supabase se necessário.
- Marcos de km: `public/marcos.json` (AutoBAn: SP-330, SP-348, SP-300; Sorocabana: SP-270, SP-280 e acessos).
- Publicação: GitHub Actions (`.github/workflows/pages.yml`) a cada push na `main`.
