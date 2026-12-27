from dataclasses import dataclass, replace
from datetime import date, timedelta

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.vendas.dto.dashboard_dto import (
    AuditoriaResumoSchema,
    KpiResumoSchema,
    PedidoAuditoriaSchema,
    PedidoDivergenciaDescontoSchema,
    PedidoDivergenciaPagamentoSchema,
    PedidoDivergenciaProdutoSchema,
    ResumoImportacaoSchema,
    SerieDuplaSchema,
    SeriePontoSchema,
)
from app.vendas.models import ItemVenda, Pagamento, Pedido, PedidoPendente, Produto
from app.vendas.service.auditoria import flag_recuperado

TOP_N = 10
LIMITE_AUDITORIA = 50


@dataclass(frozen=True)
class FiltrosDashboard:
    data_inicio: date | None = None
    data_fim: date | None = None
    vendedor: str | None = None
    forma_pagamento: str | None = None
    loja: int | None = None


class ServiceDashboard:
    def __init__(self, session: Session) -> None:
        self.session = session

    @staticmethod
    def _filtrar_periodo[T](stmt: Select[T], coluna, data_inicio: date | None, data_fim: date | None) -> Select[T]:
        if data_inicio is not None:
            stmt = stmt.where(coluna >= data_inicio)
        if data_fim is not None:
            stmt = stmt.where(coluna <= data_fim)
        return stmt

    @staticmethod
    def _pedido_tem_pagamento(loja_col, pedido_col, tipo: str):
        return (
            select(Pagamento.id)
            .where(Pagamento.loja == loja_col, Pagamento.pedido == pedido_col, Pagamento.tipo_pagamento == tipo)
            .exists()
        )

    @staticmethod
    def _pedido_do_vendedor(loja_col, pedido_col, vendedor: str):
        return (
            select(Pedido.id)
            .where(Pedido.loja == loja_col, Pedido.pedido == pedido_col, Pedido.vendedor == vendedor)
            .exists()
        )

    def _aplicar_filtros_pedido[T](self, stmt: Select[T], f: FiltrosDashboard) -> Select[T]:
        stmt = self._filtrar_periodo(stmt, Pedido.data, f.data_inicio, f.data_fim)
        if f.vendedor:
            stmt = stmt.where(Pedido.vendedor == f.vendedor)
        if f.forma_pagamento:
            stmt = stmt.where(self._pedido_tem_pagamento(Pedido.loja, Pedido.pedido, f.forma_pagamento))
        if f.loja is not None:
            stmt = stmt.where(Pedido.loja == f.loja)
        return stmt

    def _aplicar_filtros_item[T](self, stmt: Select[T], f: FiltrosDashboard) -> Select[T]:
        stmt = self._filtrar_periodo(stmt, ItemVenda.data, f.data_inicio, f.data_fim)
        if f.vendedor:
            stmt = stmt.where(self._pedido_do_vendedor(ItemVenda.loja, ItemVenda.pedido, f.vendedor))
        if f.forma_pagamento:
            stmt = stmt.where(self._pedido_tem_pagamento(ItemVenda.loja, ItemVenda.pedido, f.forma_pagamento))
        if f.loja is not None:
            stmt = stmt.where(ItemVenda.loja == f.loja)
        return stmt

    def _aplicar_filtros_pagamento[T](self, stmt: Select[T], f: FiltrosDashboard) -> Select[T]:
        stmt = self._filtrar_periodo(stmt, Pagamento.data, f.data_inicio, f.data_fim)
        if f.vendedor:
            stmt = stmt.where(self._pedido_do_vendedor(Pagamento.loja, Pagamento.pedido, f.vendedor))
        if f.forma_pagamento:
            stmt = stmt.where(Pagamento.tipo_pagamento == f.forma_pagamento)
        if f.loja is not None:
            stmt = stmt.where(Pagamento.loja == f.loja)
        return stmt

    def opcoes_filtro(self) -> dict[str, list]:
        vendedor = func.coalesce(Pedido.vendedor, "NAO INFORMADO")
        vendedores = self.session.execute(select(vendedor).distinct().order_by(vendedor)).scalars().all()
        formas = (
            self.session.execute(select(Pagamento.tipo_pagamento).distinct().order_by(Pagamento.tipo_pagamento))
            .scalars()
            .all()
        )
        lojas = self.session.execute(select(Pedido.loja).distinct().order_by(Pedido.loja)).scalars().all()
        return {"vendedores": list(vendedores), "formas_pagamento": list(formas), "lojas": list(lojas)}

    def pendencias_nao_resolvidas(self, f: FiltrosDashboard) -> int:
        # Pedidos que chegaram com data divergente da ja existente no banco
        # e ficaram parados esperando um admin decidir qual versao vale (tela
        # /importar/pendencias). Enquanto nao resolvido, esse movimento nao
        # entra em nenhum relatorio - o dashboard so avisa que ha pendencia.
        stmt = select(func.count(PedidoPendente.id)).where(PedidoPendente.resolvido.is_(False))
        if f.loja is not None:
            stmt = stmt.where(PedidoPendente.loja == f.loja)
        return self.session.execute(stmt).scalar_one()

    def kpis(self, f: FiltrosDashboard) -> KpiResumoSchema:
        stmt = select(
            func.count(Pedido.id),
            func.coalesce(func.sum(Pedido.valor_liquido), 0.0),
            func.coalesce(func.sum(Pedido.valor_desconto), 0.0),
        )
        stmt = self._aplicar_filtros_pedido(stmt, f)
        total_pedidos, valor_total_liquido, total_desconto = self.session.execute(stmt).one()

        stmt_itens = select(
            func.coalesce(func.sum(ItemVenda.quantidade), 0.0),
            func.coalesce(func.sum(ItemVenda.custo), 0.0),
            func.coalesce(func.sum(ItemVenda.valor_total - ItemVenda.custo), 0.0),
            func.coalesce(func.sum(ItemVenda.valor_total), 0.0),
        )
        stmt_itens = self._aplicar_filtros_item(stmt_itens, f)
        total_itens_vendidos, custo_total, margem_bruta, valor_total_itens = self.session.execute(stmt_itens).one()

        ticket_medio = (valor_total_liquido / total_pedidos) if total_pedidos else 0.0
        margem_percentual = (margem_bruta / valor_total_itens * 100) if valor_total_itens else 0.0

        return KpiResumoSchema(
            total_pedidos=total_pedidos,
            valor_total_liquido=round(valor_total_liquido, 2),
            ticket_medio=round(ticket_medio, 2),
            total_desconto=round(total_desconto, 2),
            total_itens_vendidos=round(total_itens_vendidos, 2),
            custo_total=round(custo_total, 2),
            margem_bruta=round(margem_bruta, 2),
            margem_percentual=round(margem_percentual, 2),
        )

    def resumo_importacao(self, f: FiltrosDashboard) -> ResumoImportacaoSchema:
        # Conferencia entre os 3 arquivos importados: a soma do valor dos
        # itens (produtos) deveria bater com o total bruto dos pedidos
        # (vendas), e o valor liquido dos pedidos deveria bater com a soma
        # dos pagamentos. Qualquer diferenca indica dado faltando/duplicado
        # em algum dos 3 arquivos.
        stmt_itens = select(func.coalesce(func.sum(ItemVenda.valor_total), 0.0))
        stmt_itens = self._aplicar_filtros_item(stmt_itens, f)
        total_produtos = self.session.execute(stmt_itens).scalar_one()

        stmt_pedidos = select(
            func.coalesce(func.sum(Pedido.total), 0.0),
            func.coalesce(func.sum(Pedido.valor_desconto), 0.0),
            func.coalesce(func.sum(Pedido.valor_liquido), 0.0),
        )
        stmt_pedidos = self._aplicar_filtros_pedido(stmt_pedidos, f)
        total_vendas_bruto, total_desconto, total_vendas_liquido = self.session.execute(stmt_pedidos).one()

        stmt_pagamentos = select(func.coalesce(func.sum(Pagamento.valor), 0.0))
        stmt_pagamentos = self._aplicar_filtros_pagamento(stmt_pagamentos, f)
        total_pagamentos = self.session.execute(stmt_pagamentos).scalar_one()

        # Total liquido calculado do lado dos PRODUTOS (bruto - desconto), para
        # comparar com o liquido que ja vem pronto no arquivo de pedidos. Uma
        # diferenca aqui indica item faltando/a mais no arquivo de produtos.
        total_produtos_liquido = total_produtos - total_desconto

        return ResumoImportacaoSchema(
            total_produtos=round(total_produtos, 2),
            total_vendas_bruto=round(total_vendas_bruto, 2),
            total_desconto=round(total_desconto, 2),
            total_vendas_liquido=round(total_vendas_liquido, 2),
            total_produtos_liquido=round(total_produtos_liquido, 2),
            diferenca_produtos=round(total_produtos_liquido - total_vendas_liquido, 2),
            total_pagamentos=round(total_pagamentos, 2),
            diferenca=round(total_vendas_liquido - total_pagamentos, 2),
        )

    def pedidos_divergentes_produtos(self, f: FiltrosDashboard) -> list[PedidoDivergenciaProdutoSchema]:
        # Pedidos cujo total (arquivo de vendas) nao bate com a soma dos
        # itens vendidos (arquivo de produtos) para o mesmo pedido - sinal
        # de que o arquivo de produtos saiu incompleto/duplicado para
        # aquele pedido especifico, mesmo que o pagamento tenha batido.
        soma_itens = func.coalesce(func.sum(ItemVenda.valor_total), 0.0)
        subq = (
            select(ItemVenda.loja, ItemVenda.pedido, soma_itens.label("soma_itens"))
            .group_by(ItemVenda.loja, ItemVenda.pedido)
            .subquery()
        )
        stmt = select(Pedido, func.coalesce(subq.c.soma_itens, 0.0)).outerjoin(
            subq, (subq.c.loja == Pedido.loja) & (subq.c.pedido == Pedido.pedido)
        )
        stmt = self._aplicar_filtros_pedido(stmt, f)
        rows = self.session.execute(stmt).all()

        divergentes = []
        for pedido, total_itens in rows:
            diferenca = round(pedido.total - total_itens, 2)
            if abs(diferenca) > 0.01:
                divergentes.append(
                    PedidoDivergenciaProdutoSchema(
                        loja=pedido.loja,
                        pedido=pedido.pedido,
                        data=pedido.data,
                        vendedor=pedido.vendedor,
                        total_pedido=round(pedido.total, 2),
                        total_itens=round(total_itens, 2),
                        diferenca=diferenca,
                    )
                )
        divergentes.sort(key=lambda d: abs(d.diferenca), reverse=True)
        return divergentes[:LIMITE_AUDITORIA]

    def pedidos_divergentes_pagamentos(self, f: FiltrosDashboard) -> list[PedidoDivergenciaPagamentoSchema]:
        # Pedidos cujo valor liquido nao bate com a soma dos pagamentos
        # recebidos para o mesmo pedido - sinal de pagamento faltando/a mais
        # no arquivo, mesmo que os produtos tenham batido. E o espelho de
        # pedidos_divergentes_produtos, mas do lado dos pagamentos: sem essa
        # lista, uma divergencia de total de pagamentos aparecia so como
        # numero agregado no resumo, sem indicar qual pedido causou.
        soma_pagamentos = func.coalesce(func.sum(Pagamento.valor), 0.0)
        subq = (
            select(Pagamento.loja, Pagamento.pedido, soma_pagamentos.label("soma_pagamentos"))
            .group_by(Pagamento.loja, Pagamento.pedido)
            .subquery()
        )
        stmt = select(Pedido, func.coalesce(subq.c.soma_pagamentos, 0.0)).outerjoin(
            subq, (subq.c.loja == Pedido.loja) & (subq.c.pedido == Pedido.pedido)
        )
        stmt = self._aplicar_filtros_pedido(stmt, f)
        rows = self.session.execute(stmt).all()

        divergentes = []
        for pedido, total_pagamentos in rows:
            diferenca = round(pedido.valor_liquido - total_pagamentos, 2)
            if abs(diferenca) > 0.01:
                divergentes.append(
                    PedidoDivergenciaPagamentoSchema(
                        loja=pedido.loja,
                        pedido=pedido.pedido,
                        data=pedido.data,
                        vendedor=pedido.vendedor,
                        valor_liquido=round(pedido.valor_liquido, 2),
                        total_pagamentos=round(total_pagamentos, 2),
                        diferenca=diferenca,
                    )
                )
        divergentes.sort(key=lambda d: abs(d.diferenca), reverse=True)
        return divergentes[:LIMITE_AUDITORIA]

    def pedidos_divergentes_desconto(self, f: FiltrosDashboard) -> list[PedidoDivergenciaDescontoSchema]:
        # Pedidos onde total - valor_desconto nao bate com valor_liquido -
        # um desconto "escondido" que o arquivo nao registrou em
        # valor_desconto/perc_desconto. Produtos e pagamentos podem bater
        # perfeitamente (o pedido como um todo reconcilia), mas o desconto
        # embutido no liquido some da auditoria de descontos quando fica
        # abaixo do limiar de 50% e o pedido nao esta marcado "Recuperado".
        stmt = self._aplicar_filtros_pedido(select(Pedido), f)
        pedidos = self.session.execute(stmt).scalars().all()

        divergentes = []
        for pedido in pedidos:
            esperado = round(pedido.total - pedido.valor_desconto, 2)
            diferenca = round(esperado - pedido.valor_liquido, 2)
            if abs(diferenca) > 0.01:
                divergentes.append(
                    PedidoDivergenciaDescontoSchema(
                        loja=pedido.loja,
                        pedido=pedido.pedido,
                        data=pedido.data,
                        vendedor=pedido.vendedor,
                        total=round(pedido.total, 2),
                        valor_desconto=round(pedido.valor_desconto, 2),
                        valor_liquido=round(pedido.valor_liquido, 2),
                        diferenca=diferenca,
                    )
                )
        divergentes.sort(key=lambda d: abs(d.diferenca), reverse=True)
        return divergentes[:LIMITE_AUDITORIA]

    def vendas_por_dia(self, f: FiltrosDashboard) -> list[SeriePontoSchema]:
        # este grafico sempre mostra o mes inteiro da referencia filtrada,
        # independente do recorte de dias escolhido no filtro de periodo.
        referencia = f.data_inicio or f.data_fim
        if referencia is not None:
            inicio_mes = referencia.replace(day=1)
            proximo_mes = (inicio_mes.replace(day=28) + timedelta(days=4)).replace(day=1)
            fim_mes = proximo_mes - timedelta(days=1)
            f = replace(f, data_inicio=inicio_mes, data_fim=fim_mes)

        stmt = select(Pedido.data, func.coalesce(func.sum(Pedido.valor_liquido), 0.0)).group_by(Pedido.data).order_by(Pedido.data)
        stmt = self._aplicar_filtros_pedido(stmt, f)
        rows = self.session.execute(stmt).all()
        return [SeriePontoSchema(chave=str(dia), valor=round(valor, 2)) for dia, valor in rows]

    def vendas_por_vendedor(self, f: FiltrosDashboard) -> list[SeriePontoSchema]:
        vendedor = func.coalesce(Pedido.vendedor, "NAO INFORMADO")
        stmt = (
            select(vendedor, func.coalesce(func.sum(Pedido.valor_liquido), 0.0))
            .group_by(vendedor)
            .order_by(func.sum(Pedido.valor_liquido).desc())
            .limit(TOP_N)
        )
        stmt = self._aplicar_filtros_pedido(stmt, f)
        rows = self.session.execute(stmt).all()
        return [SeriePontoSchema(chave=nome, valor=round(valor, 2)) for nome, valor in rows]

    def vendas_por_loja(self, f: FiltrosDashboard) -> list[SeriePontoSchema]:
        stmt = (
            select(Pedido.loja, func.coalesce(func.sum(Pedido.valor_liquido), 0.0))
            .group_by(Pedido.loja)
            .order_by(func.sum(Pedido.valor_liquido).desc())
        )
        stmt = self._aplicar_filtros_pedido(stmt, f)
        rows = self.session.execute(stmt).all()
        return [SeriePontoSchema(chave=f"Loja {loja}", valor=round(valor, 2)) for loja, valor in rows]

    def formas_pagamento(self, f: FiltrosDashboard) -> list[SeriePontoSchema]:
        stmt = (
            select(Pagamento.tipo_pagamento, func.coalesce(func.sum(Pagamento.valor), 0.0))
            .group_by(Pagamento.tipo_pagamento)
            .order_by(func.sum(Pagamento.valor).desc())
        )
        stmt = self._aplicar_filtros_pagamento(stmt, f)
        rows = self.session.execute(stmt).all()
        return [SeriePontoSchema(chave=tipo, valor=round(valor, 2)) for tipo, valor in rows]

    def top_produtos(self, f: FiltrosDashboard) -> list[SerieDuplaSchema]:
        stmt = (
            select(
                Produto.nome,
                func.coalesce(func.sum(ItemVenda.valor_total), 0.0),
                func.coalesce(func.sum(ItemVenda.quantidade), 0.0),
            )
            .join(Produto, Produto.cod_prod == ItemVenda.cod_prod)
            .group_by(Produto.nome)
            .order_by(func.sum(ItemVenda.valor_total).desc())
            .limit(TOP_N)
        )
        stmt = self._aplicar_filtros_item(stmt, f)
        rows = self.session.execute(stmt).all()
        return [SerieDuplaSchema(chave=nome, valor=round(valor, 2), valor_secundario=round(qtd, 2)) for nome, valor, qtd in rows]

    def top_grupos(self, f: FiltrosDashboard) -> list[SeriePontoSchema]:
        grupo = func.coalesce(Produto.grupo, "SEM GRUPO")
        stmt = (
            select(grupo, func.coalesce(func.sum(ItemVenda.valor_total), 0.0))
            .join(Produto, Produto.cod_prod == ItemVenda.cod_prod)
            .group_by(grupo)
            .order_by(func.sum(ItemVenda.valor_total).desc())
            .limit(TOP_N)
        )
        stmt = self._aplicar_filtros_item(stmt, f)
        rows = self.session.execute(stmt).all()
        return [SeriePontoSchema(chave=nome, valor=round(valor, 2)) for nome, valor in rows]

    def margem_por_grupo(self, f: FiltrosDashboard) -> list[SeriePontoSchema]:
        grupo = func.coalesce(Produto.grupo, "SEM GRUPO")
        stmt = (
            select(grupo, func.coalesce(func.sum(ItemVenda.valor_total - ItemVenda.custo), 0.0))
            .join(Produto, Produto.cod_prod == ItemVenda.cod_prod)
            .group_by(grupo)
            .order_by(func.sum(ItemVenda.valor_total - ItemVenda.custo).desc())
            .limit(TOP_N)
        )
        stmt = self._aplicar_filtros_item(stmt, f)
        rows = self.session.execute(stmt).all()
        return [SeriePontoSchema(chave=nome, valor=round(valor, 2)) for nome, valor in rows]

    def pedidos_por_cidade(self, f: FiltrosDashboard) -> list[SeriePontoSchema]:
        cidade = func.coalesce(Pedido.cidade, "NAO INFORMADA")
        stmt = (
            select(cidade, func.count(Pedido.id))
            .group_by(cidade)
            .order_by(func.count(Pedido.id).desc())
            .limit(TOP_N)
        )
        stmt = self._aplicar_filtros_pedido(stmt, f)
        rows = self.session.execute(stmt).all()
        return [SeriePontoSchema(chave=nome, valor=float(qtd)) for nome, qtd in rows]

    def identificacao_cliente(self, f: FiltrosDashboard) -> list[SeriePontoSchema]:
        identificado = (Pedido.cliente.is_not(None)) & (Pedido.cliente != "")
        stmt = select(identificado, func.count(Pedido.id)).group_by(identificado)
        stmt = self._aplicar_filtros_pedido(stmt, f)
        rows = self.session.execute(stmt).all()
        resultado = {"Identificado": 0.0, "Nao identificado": 0.0}
        for is_identificado, qtd in rows:
            chave = "Identificado" if is_identificado else "Nao identificado"
            resultado[chave] = float(qtd)
        return [SeriePontoSchema(chave=chave, valor=valor) for chave, valor in resultado.items()]

    def auditoria_resumo(self, f: FiltrosDashboard) -> AuditoriaResumoSchema:
        stmt = select(func.count(Pedido.id), func.coalesce(func.sum(Pedido.valor_desconto), 0.0)).where(flag_recuperado())
        stmt = self._aplicar_filtros_pedido(stmt, f)
        total, valor_desconto = self.session.execute(stmt).one()
        return AuditoriaResumoSchema(total_pedidos=total, valor_desconto_total=round(valor_desconto, 2))

    def auditoria_por_vendedor(self, f: FiltrosDashboard) -> list[SeriePontoSchema]:
        vendedor = func.coalesce(Pedido.vendedor, "NAO INFORMADO")
        stmt = (
            select(vendedor, func.count(Pedido.id))
            .where(flag_recuperado())
            .group_by(vendedor)
            .order_by(func.count(Pedido.id).desc())
            .limit(TOP_N)
        )
        stmt = self._aplicar_filtros_pedido(stmt, f)
        rows = self.session.execute(stmt).all()
        return [SeriePontoSchema(chave=nome, valor=float(qtd)) for nome, qtd in rows]

    def auditoria_pedidos(self, f: FiltrosDashboard) -> list[PedidoAuditoriaSchema]:
        stmt = select(Pedido).where(flag_recuperado())
        stmt = self._aplicar_filtros_pedido(stmt, f)
        stmt = stmt.order_by(Pedido.valor_desconto.desc()).limit(LIMITE_AUDITORIA)
        pedidos = self.session.execute(stmt).scalars().all()
        return [
            PedidoAuditoriaSchema(
                loja=p.loja,
                pedido=p.pedido,
                data=p.data,
                hora=p.hora,
                vendedor=p.vendedor,
                cliente=p.cliente,
                total=p.total,
                perc_desconto=p.perc_desconto,
                valor_desconto=p.valor_desconto,
                valor_liquido=p.valor_liquido,
                situacao=p.situacao,
            )
            for p in pedidos
        ]
