(function () {
  const root = getComputedStyle(document.documentElement);
  const color = (name) => root.getPropertyValue(name).trim();

  const palette = [
    color("--series-1"),
    color("--series-2"),
    color("--series-3"),
    color("--series-4"),
    color("--series-5"),
    color("--series-6"),
    color("--series-7"),
    color("--series-8"),
  ];

  const textSecondary = color("--text-secondary");
  const gridline = color("--gridline");

  Chart.defaults.font.family = "system-ui, -apple-system, 'Segoe UI', sans-serif";
  Chart.defaults.color = textSecondary;
  Chart.defaults.borderColor = gridline;

  const moeda = (valor) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor || 0);

  const numero = (valor) => new Intl.NumberFormat("pt-BR").format(valor || 0);

  const charts = {};
  let resumoAtual = null;

  const TRUNCATE_LEN = 22;
  function truncar(texto) {
    if (!texto || texto.length <= TRUNCATE_LEN) return texto;
    return texto.slice(0, TRUNCATE_LEN - 1).trimEnd() + "…";
  }

  function renderBar(id, labels, data, { horizontal = false, colorIndex = 0 } = {}) {
    const ctx = document.getElementById(id).getContext("2d");
    if (charts[id]) charts[id].destroy();

    const eixoCategoria = horizontal ? "y" : "x";
    const eixoValor = horizontal ? "x" : "y";

    charts[id] = new Chart(ctx, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            data,
            backgroundColor: palette[colorIndex],
            borderRadius: 4,
            maxBarThickness: 36,
          },
        ],
      },
      options: {
        indexAxis: horizontal ? "y" : "x",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { title: (items) => labels[items[0].dataIndex] } },
        },
        scales: {
          [eixoCategoria]: {
            grid: { display: !horizontal },
            ticks: {
              callback: function (value) {
                return truncar(this.getLabelForValue(value));
              },
            },
          },
          [eixoValor]: { grid: { display: horizontal } },
        },
      },
    });
  }

  function renderLine(id, labels, data) {
    const ctx = document.getElementById(id).getContext("2d");
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            data,
            borderColor: palette[0],
            backgroundColor: palette[0] + "1a",
            fill: true,
            tension: 0.25,
            pointRadius: 3,
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
      },
    });
  }

  function renderDoughnut(id, labels, data, { legendaId, legendaFormato = moeda } = {}) {
    const ctx = document.getElementById(id).getContext("2d");
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels,
        datasets: [{ data, backgroundColor: palette, borderWidth: 2, borderColor: color("--surface-1") }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: !legendaId, position: "bottom" } },
      },
    });

    if (!legendaId) return;
    const tbody = document.querySelector(`#${legendaId} tbody`);
    if (!tbody) return;
    const total = data.reduce((soma, valor) => soma + valor, 0);
    const linhas = labels.map(
      (label, i) => `
      <tr>
        <td><span class="legenda-cor" style="background: ${palette[i % palette.length]};"></span>${escapeHtml(label)}</td>
        <td>${legendaFormato(data[i])}</td>
      </tr>`
    );
    linhas.push(`<tr class="legenda-total"><td>Total</td><td>${legendaFormato(total)}</td></tr>`);
    tbody.innerHTML = linhas.join("");
  }

  function renderTrend(id, atual, anterior, { inverso = false } = {}) {
    const el = document.getElementById(id);
    if (!el) return;
    if (anterior === null) {
      // resumo/kpis anterior vieram null: o periodo filtrado nao tem um
      // equivalente no mes anterior (ex: filtro termina dia 31 e o mes
      // anterior nao tem dia 31).
      el.textContent = "Sem periodo equivalente no mes anterior";
      el.className = "caixa-trend";
      return;
    }
    if (anterior === undefined || anterior === 0) {
      el.textContent = "";
      el.className = "caixa-trend";
      return;
    }
    const delta = ((atual - anterior) / Math.abs(anterior)) * 100;
    const subiu = delta >= 0;
    const bom = inverso ? !subiu : subiu;
    el.className = "caixa-trend " + (bom ? "up" : "down");
    const seta = subiu ? "▲" : "▼";
    el.textContent = `${seta} ${Math.abs(delta).toFixed(1)}% vs periodo anterior`;
  }

  function escapeHtml(value) {
    const div = document.createElement("div");
    div.textContent = value == null ? "" : String(value);
    return div.innerHTML;
  }

  function badgeSituacao(situacao, percDesconto) {
    if (situacao && situacao.trim()) {
      return `<span class="badge badge-admin">${escapeHtml(situacao)}</span>`;
    }
    if (percDesconto >= 50) {
      return `<span class="badge" style="background: rgba(208,59,59,0.12); color: var(--critical);">Desconto alto</span>`;
    }
    return "-";
  }

  function renderTabelaAuditoria(pedidos) {
    const tbody = document.getElementById("tabela-auditoria");
    if (!pedidos.length) {
      tbody.innerHTML = '<tr><td colspan="9" style="color: var(--text-muted);">Nenhum pedido sinalizado neste periodo.</td></tr>';
      return;
    }
    tbody.innerHTML = pedidos
      .map(
        (p) => `
      <tr>
        <td data-label="Pedido"><a class="table-link" href="/pedidos/${p.loja}/${p.pedido}">${p.pedido}</a></td>
        <td data-label="Data">${p.data}</td>
        <td data-label="Vendedor">${escapeHtml(p.vendedor) || "-"}</td>
        <td data-label="Cliente">${escapeHtml(p.cliente) || "-"}</td>
        <td data-label="Total">${moeda(p.total)}</td>
        <td data-label="% Desconto">${p.perc_desconto.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}%</td>
        <td data-label="Valor desconto">${moeda(p.valor_desconto)}</td>
        <td data-label="Valor liquido">${moeda(p.valor_liquido)}</td>
        <td data-label="Situacao">${badgeSituacao(p.situacao, p.perc_desconto)}</td>
      </tr>`
      )
      .join("");
  }

  async function carregarFiltros() {
    const resp = await fetch("/api/dashboard/filtros");
    if (!resp.ok) return;
    const data = await resp.json();

    const selectLoja = document.getElementById("filtro-loja");
    data.lojas.forEach((loja) => {
      const option = document.createElement("option");
      option.value = loja;
      option.textContent = `Loja ${loja}`;
      selectLoja.appendChild(option);
    });

    const selectVendedor = document.getElementById("filtro-vendedor");
    data.vendedores.forEach((nome) => {
      const option = document.createElement("option");
      option.value = nome;
      option.textContent = nome;
      selectVendedor.appendChild(option);
    });

    const selectPagamento = document.getElementById("filtro-pagamento");
    data.formas_pagamento.forEach((tipo) => {
      const option = document.createElement("option");
      option.value = tipo;
      option.textContent = tipo;
      selectPagamento.appendChild(option);
    });
  }

  async function carregar(params) {
    const query = new URLSearchParams(params).toString();
    const resp = await fetch(`/api/dashboard/resumo?${query}`);
    if (!resp.ok) return;
    const data = await resp.json();

    const alertaPendencias = document.getElementById("alerta-pendencias");
    if (alertaPendencias) {
      const qtdPendencias = data.pendencias_nao_resolvidas || 0;
      alertaPendencias.classList.toggle("hidden", qtdPendencias === 0);
      document.getElementById("alerta-pendencias-texto").textContent =
        qtdPendencias === 1
          ? "1 pedido com data divergente esta aguardando revisao manual."
          : `${numero(qtdPendencias)} pedidos com data divergente estao aguardando revisao manual.`;
    }

    const resumo = data.resumo_importacao;
    document.getElementById("resumo-valor-pedidos").textContent = moeda(resumo.total_vendas_liquido);
    document.getElementById("resumo-qtd-pedidos").textContent = numero(data.kpis.total_pedidos);
    document.getElementById("resumo-qtd-itens").textContent = `${numero(data.kpis.total_itens_vendidos)} un.`;
    document.getElementById("resumo-produtos-bruto").textContent = moeda(resumo.total_produtos);
    document.getElementById("resumo-desconto").textContent = `-${moeda(resumo.total_desconto)}`;
    document.getElementById("resumo-custo").textContent = moeda(data.kpis.custo_total);
    document.getElementById("resumo-margem").textContent = moeda(data.kpis.margem_bruta);
    document.getElementById("resumo-margem-percentual").textContent = `${data.kpis.margem_percentual.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}% de margem`;
    document.getElementById("resumo-produtos-liquido").textContent = moeda(resumo.total_produtos_liquido);
    document.getElementById("resumo-ticket").textContent = moeda(data.kpis.ticket_medio);
    document.getElementById("resumo-pagamentos").textContent = moeda(resumo.total_pagamentos);

    const resumoAnterior = data.resumo_anterior;
    const kpisAnterior = data.kpis_anterior;
    renderTrend("resumo-valor-pedidos-trend", resumo.total_vendas_liquido, resumoAnterior && resumoAnterior.total_vendas_liquido);
    renderTrend("resumo-qtd-pedidos-trend", data.kpis.total_pedidos, kpisAnterior && kpisAnterior.total_pedidos);
    renderTrend("resumo-qtd-itens-trend", data.kpis.total_itens_vendidos, kpisAnterior && kpisAnterior.total_itens_vendidos);
    renderTrend("resumo-produtos-bruto-trend", resumo.total_produtos, resumoAnterior && resumoAnterior.total_produtos);
    renderTrend("resumo-desconto-trend", resumo.total_desconto, resumoAnterior && resumoAnterior.total_desconto, { inverso: true });
    renderTrend("resumo-custo-trend", data.kpis.custo_total, kpisAnterior && kpisAnterior.custo_total, { inverso: true });
    renderTrend("resumo-margem-trend", data.kpis.margem_bruta, kpisAnterior && kpisAnterior.margem_bruta);
    renderTrend("resumo-produtos-liquido-trend", resumo.total_produtos_liquido, resumoAnterior && resumoAnterior.total_produtos_liquido);
    renderTrend("resumo-ticket-trend", data.kpis.ticket_medio, kpisAnterior && kpisAnterior.ticket_medio);
    renderTrend("resumo-pagamentos-trend", resumo.total_pagamentos, resumoAnterior && resumoAnterior.total_pagamentos);

    // Destaca em vermelho os campos que nao batem: produtos (bruto - desconto)
    // deveria fechar com o valor do pedido, que por sua vez deveria fechar
    // com o total pago. Diferencas de ate 10 centavos sao so arredondamento
    // de calculo e nao precisam virar alerta visual - ficam visiveis no
    // modal de detalhes do total de pagamentos.
    const LIMITE_DIVERGENCIA = 0.1;
    const produtosDivergem = Math.abs(resumo.diferenca_produtos) > LIMITE_DIVERGENCIA;
    const pagamentosDivergem = Math.abs(resumo.diferenca) > LIMITE_DIVERGENCIA;
    document.getElementById("caixa-produtos-bruto").classList.toggle("caixa-alerta", produtosDivergem);
    document.getElementById("caixa-desconto").classList.toggle("caixa-alerta", produtosDivergem);
    document.getElementById("caixa-produtos-liquido").classList.toggle("caixa-alerta", produtosDivergem);
    document.getElementById("caixa-valor-pedidos").classList.toggle("caixa-alerta", produtosDivergem || pagamentosDivergem);
    document.getElementById("caixa-pagamentos").classList.toggle("caixa-alerta", produtosDivergem || pagamentosDivergem);

    resumoAtual = resumo;

    const divergentes = data.pedidos_divergentes_produtos;
    const blocoDivergencia = document.getElementById("bloco-divergencia-produtos");
    blocoDivergencia.classList.toggle("hidden", divergentes.length === 0);
    document.getElementById("tabela-divergencia-produtos").innerHTML = divergentes
      .map(
        (p) => `
      <tr>
        <td data-label="Pedido"><a class="table-link" href="/pedidos/${p.loja}/${p.pedido}?data=${p.data}">${p.pedido}</a></td>
        <td data-label="Data">${p.data}</td>
        <td data-label="Vendedor">${escapeHtml(p.vendedor) || "-"}</td>
        <td data-label="Total venda">${moeda(p.total_pedido)}</td>
        <td data-label="Soma itens">${moeda(p.total_itens)}</td>
        <td data-label="Diferenca" style="color: var(--critical); font-weight: 600;">${moeda(p.diferenca)}</td>
      </tr>`
      )
      .join("");

    const divergentesPagamentos = data.pedidos_divergentes_pagamentos;
    const blocoDivergenciaPagamentos = document.getElementById("bloco-divergencia-pagamentos");
    blocoDivergenciaPagamentos.classList.toggle("hidden", divergentesPagamentos.length === 0);
    document.getElementById("tabela-divergencia-pagamentos").innerHTML = divergentesPagamentos
      .map(
        (p) => `
      <tr>
        <td data-label="Pedido"><a class="table-link" href="/pedidos/${p.loja}/${p.pedido}?data=${p.data}">${p.pedido}</a></td>
        <td data-label="Data">${p.data}</td>
        <td data-label="Vendedor">${escapeHtml(p.vendedor) || "-"}</td>
        <td data-label="Valor liquido">${moeda(p.valor_liquido)}</td>
        <td data-label="Soma pagamentos">${moeda(p.total_pagamentos)}</td>
        <td data-label="Diferenca" style="color: var(--critical); font-weight: 600;">${moeda(p.diferenca)}</td>
      </tr>`
      )
      .join("");

    const divergentesDesconto = data.pedidos_divergentes_desconto;
    const blocoDivergenciaDesconto = document.getElementById("bloco-divergencia-desconto");
    blocoDivergenciaDesconto.classList.toggle("hidden", divergentesDesconto.length === 0);
    document.getElementById("tabela-divergencia-desconto").innerHTML = divergentesDesconto
      .map(
        (p) => `
      <tr>
        <td data-label="Pedido"><a class="table-link" href="/pedidos/${p.loja}/${p.pedido}?data=${p.data}">${p.pedido}</a></td>
        <td data-label="Data">${p.data}</td>
        <td data-label="Vendedor">${escapeHtml(p.vendedor) || "-"}</td>
        <td data-label="Total">${moeda(p.total)}</td>
        <td data-label="Desconto registrado">${moeda(p.valor_desconto)}</td>
        <td data-label="Valor liquido">${moeda(p.valor_liquido)}</td>
        <td data-label="Diferenca" style="color: var(--critical); font-weight: 600;">${moeda(p.diferenca)}</td>
      </tr>`
      )
      .join("");

    renderLine(
      "chart-vendas-dia",
      data.vendas_por_dia.map((p) => p.chave),
      data.vendas_por_dia.map((p) => p.valor)
    );

    renderDoughnut(
      "chart-pagamento",
      data.formas_pagamento.map((p) => p.chave),
      data.formas_pagamento.map((p) => p.valor),
      { legendaId: "legenda-pagamento" }
    );

    renderBar(
      "chart-vendedor",
      data.vendas_por_vendedor.map((p) => p.chave),
      data.vendas_por_vendedor.map((p) => p.valor),
      { horizontal: true, colorIndex: 0 }
    );

    const cardRankingLoja = document.getElementById("card-ranking-loja");
    if (!params.loja) {
      cardRankingLoja.classList.remove("hidden");
      renderBar(
        "chart-loja",
        data.vendas_por_loja.map((p) => p.chave),
        data.vendas_por_loja.map((p) => p.valor),
        { horizontal: true, colorIndex: 7 }
      );
    } else {
      cardRankingLoja.classList.add("hidden");
    }

    renderBar(
      "chart-produtos",
      data.top_produtos.map((p) => p.chave),
      data.top_produtos.map((p) => p.valor),
      { horizontal: true, colorIndex: 4 }
    );

    renderBar(
      "chart-grupos",
      data.top_grupos.map((p) => p.chave),
      data.top_grupos.map((p) => p.valor),
      { horizontal: true, colorIndex: 2 }
    );

    renderBar(
      "chart-margem",
      data.margem_por_grupo.map((p) => p.chave),
      data.margem_por_grupo.map((p) => p.valor),
      { horizontal: true, colorIndex: 5 }
    );

    renderBar(
      "chart-cidade",
      data.pedidos_por_cidade.map((p) => p.chave),
      data.pedidos_por_cidade.map((p) => p.valor),
      { horizontal: true, colorIndex: 1 }
    );

    renderDoughnut(
      "chart-cliente",
      data.identificacao_cliente.map((p) => p.chave),
      data.identificacao_cliente.map((p) => p.valor)
    );

    document.getElementById("kpi-auditoria-total").textContent = numero(data.auditoria_resumo.total_pedidos);
    document.getElementById("kpi-auditoria-valor").textContent = moeda(data.auditoria_resumo.valor_desconto_total);

    renderBar(
      "chart-auditoria-vendedor",
      data.auditoria_por_vendedor.map((p) => p.chave),
      data.auditoria_por_vendedor.map((p) => p.valor),
      { horizontal: true, colorIndex: 1 }
    );

    renderTabelaAuditoria(data.auditoria_pedidos);
  }

  function abrirModalConciliacao() {
    if (!resumoAtual) return;
    const r = resumoAtual;
    document.getElementById("modal-produtos-bruto").textContent = moeda(r.total_produtos);
    document.getElementById("modal-desconto").textContent = `-${moeda(r.total_desconto)}`;
    document.getElementById("modal-produtos-liquido").textContent = moeda(r.total_produtos_liquido);
    document.getElementById("modal-valor-pedidos").textContent = moeda(r.total_vendas_liquido);
    document.getElementById("modal-diferenca-produtos").textContent = moeda(r.diferenca_produtos);
    document.getElementById("modal-pagamentos").textContent = moeda(r.total_pagamentos);
    document.getElementById("modal-diferenca-pagamentos").textContent = moeda(r.diferenca);

    const diferencaProdutosEl = document.getElementById("modal-diferenca-produtos");
    diferencaProdutosEl.classList.toggle("caixa-valor-negativo", Math.abs(r.diferenca_produtos) >= 0.01);
    const diferencaPagamentosEl = document.getElementById("modal-diferenca-pagamentos");
    diferencaPagamentosEl.classList.toggle("caixa-valor-negativo", Math.abs(r.diferenca) >= 0.01);

    document.getElementById("modal-conciliacao").classList.remove("hidden");
  }

  function fecharModalConciliacao() {
    document.getElementById("modal-conciliacao").classList.add("hidden");
  }

  document.getElementById("btn-detalhes-pagamentos").addEventListener("click", abrirModalConciliacao);
  document.getElementById("modal-conciliacao-fechar").addEventListener("click", fecharModalConciliacao);
  document.getElementById("modal-conciliacao").addEventListener("click", (event) => {
    if (event.target.id === "modal-conciliacao") fecharModalConciliacao();
  });

  function formatarData(data) {
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const dia = String(data.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
  }

  function periodoMesVigente() {
    const hoje = new Date();
    const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    return { data_inicio: formatarData(inicio), data_fim: formatarData(hoje) };
  }

  function aplicarPeriodoPadrao() {
    const { data_inicio, data_fim } = periodoMesVigente();
    form.data_inicio.value = data_inicio;
    form.data_fim.value = data_fim;
    return { data_inicio, data_fim };
  }

  const form = document.getElementById("filtros-form");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const params = Object.fromEntries(formData.entries());
    Object.keys(params).forEach((key) => {
      if (!params[key]) delete params[key];
    });
    carregar(params);
  });

  document.getElementById("btn-limpar").addEventListener("click", () => {
    form.reset();
    const params = aplicarPeriodoPadrao();
    carregar(params);
  });

  carregarFiltros();
  carregar(aplicarPeriodoPadrao());
})();
