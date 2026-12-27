from calendar import monthrange
from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, Query, Request

from app.shared.security.security import get_current_user
from app.shared.templates import templates
from app.vendas.router.dependencies import get_dashboard_service
from app.vendas.service.service_dashboard import FiltrosDashboard, ServiceDashboard

router = APIRouter(dependencies=[Depends(get_current_user)])


@router.get("/")
def dashboard_page(request: Request, current_user: dict[str, Any] = Depends(get_current_user)):
    return templates.TemplateResponse(request, "dashboard.html", {"current_user": current_user})


def _mesmo_dia_mes_anterior(d: date) -> date | None:
    ano, mes = (d.year - 1, 12) if d.month == 1 else (d.year, d.month - 1)
    ultimo_dia_mes_anterior = monthrange(ano, mes)[1]
    if d.day > ultimo_dia_mes_anterior:
        # Esse dia nao existe no mes anterior (ex: 31/mar nao tem 31/fev) -
        # nao da pra montar um periodo equivalente para comparar.
        return None
    return date(ano, mes, d.day)


def _periodo_anterior(data_inicio: date | None, data_fim: date | None) -> tuple[date, date] | None:
    if data_inicio is None or data_fim is None:
        return None
    anterior_inicio = _mesmo_dia_mes_anterior(data_inicio)
    anterior_fim = _mesmo_dia_mes_anterior(data_fim)
    if anterior_inicio is None or anterior_fim is None:
        return None
    return anterior_inicio, anterior_fim


@router.get("/api/dashboard/filtros")
def api_filtros(service: ServiceDashboard = Depends(get_dashboard_service)):
    return service.opcoes_filtro()


@router.get("/api/dashboard/resumo")
def api_resumo(
    data_inicio: date | None = Query(default=None),
    data_fim: date | None = Query(default=None),
    vendedor: str | None = Query(default=None),
    forma_pagamento: str | None = Query(default=None),
    loja: int | None = Query(default=None),
    service: ServiceDashboard = Depends(get_dashboard_service),
):
    filtros = FiltrosDashboard(
        data_inicio=data_inicio,
        data_fim=data_fim,
        vendedor=vendedor or None,
        forma_pagamento=forma_pagamento or None,
        loja=loja,
    )

    periodo_anterior = _periodo_anterior(data_inicio, data_fim)
    filtros_anterior = (
        FiltrosDashboard(
            data_inicio=periodo_anterior[0],
            data_fim=periodo_anterior[1],
            vendedor=filtros.vendedor,
            forma_pagamento=filtros.forma_pagamento,
            loja=filtros.loja,
        )
        if periodo_anterior
        else None
    )
    kpis_anterior = service.kpis(filtros_anterior) if filtros_anterior else None
    resumo_anterior = service.resumo_importacao(filtros_anterior) if filtros_anterior else None

    return {
        "kpis": service.kpis(filtros),
        "kpis_anterior": kpis_anterior,
        "resumo_importacao": service.resumo_importacao(filtros),
        "resumo_anterior": resumo_anterior,
        "pendencias_nao_resolvidas": service.pendencias_nao_resolvidas(filtros),
        "pedidos_divergentes_produtos": service.pedidos_divergentes_produtos(filtros),
        "pedidos_divergentes_pagamentos": service.pedidos_divergentes_pagamentos(filtros),
        "pedidos_divergentes_desconto": service.pedidos_divergentes_desconto(filtros),
        "vendas_por_dia": service.vendas_por_dia(filtros),
        "vendas_por_vendedor": service.vendas_por_vendedor(filtros),
        "vendas_por_loja": service.vendas_por_loja(filtros),
        "formas_pagamento": service.formas_pagamento(filtros),
        "top_produtos": service.top_produtos(filtros),
        "top_grupos": service.top_grupos(filtros),
        "margem_por_grupo": service.margem_por_grupo(filtros),
        "pedidos_por_cidade": service.pedidos_por_cidade(filtros),
        "identificacao_cliente": service.identificacao_cliente(filtros),
        "auditoria_resumo": service.auditoria_resumo(filtros),
        "auditoria_por_vendedor": service.auditoria_por_vendedor(filtros),
        "auditoria_pedidos": service.auditoria_pedidos(filtros),
    }
