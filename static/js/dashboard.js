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

    // Destaca em vermelho os campos que nao batem: produtos (bruto - desconto)
    // deveria fechar com o valor do pedido, que por sua vez deveria fechar
    // com o total pago.
    const produtosDivergem = Math.abs(resumo.diferenca_produtos) >= 0.01;
    const pagamentosDivergem = Math.abs(resumo.diferenca) >= 0.01;
    document.getElementById("caixa-produtos-bruto").classList.toggle("caixa-alerta", produtosDivergem);
    document.getElementById("caixa-desconto").classList.toggle("caixa-alerta", produtosDivergem);
    document.getElementById("caixa-produtos-liquido").classList.toggle("caixa-alerta", produtosDivergem);
    document.getElementById("caixa-valor-pedidos").classList.toggle("caixa-alerta", produtosDivergem || pagamentosDivergem);
    document.getElementById("caixa-pagamentos").classList.toggle("caixa-alerta", pagamentosDivergem);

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

  function formatarData(data) {
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const dia = String(data.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
  }

  function periodoMesVigente() {
    const hoje = new Date();
    const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    const fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
    return { data_inicio: formatarData(inicio), data_fim: formatarData(fim) };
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
