from datetime import date, time

from pydantic import BaseModel


class FiltroPeriodo(BaseModel):
    data_inicio: date | None = None
    data_fim: date | None = None


class KpiResumoSchema(BaseModel):
    total_pedidos: int
    valor_total_liquido: float
    ticket_medio: float
    total_desconto: float
    total_itens_vendidos: float
    custo_total: float
    margem_bruta: float
    margem_percentual: float


class SeriePontoSchema(BaseModel):
    chave: str
    valor: float


class SerieDuplaSchema(BaseModel):
    chave: str
    valor: float
    valor_secundario: float = 0


class ResumoImportacaoSchema(BaseModel):
    total_produtos: float
    total_vendas_bruto: float
    total_desconto: float
    total_vendas_liquido: float
    total_produtos_liquido: float
    diferenca_produtos: float
    total_pagamentos: float
    diferenca: float


class PedidoDivergenciaProdutoSchema(BaseModel):
    loja: int
    pedido: int
    data: date
    vendedor: str | None
    total_pedido: float
    total_itens: float
    diferenca: float


class PedidoDivergenciaPagamentoSchema(BaseModel):
    loja: int
    pedido: int
    data: date
    vendedor: str | None
    valor_liquido: float
    total_pagamentos: float
    diferenca: float


class PedidoDivergenciaDescontoSchema(BaseModel):
    loja: int
    pedido: int
    data: date
    vendedor: str | None
    total: float
    valor_desconto: float
    valor_liquido: float
    diferenca: float


class AuditoriaResumoSchema(BaseModel):
    total_pedidos: int
    valor_desconto_total: float


class PedidoAuditoriaSchema(BaseModel):
    loja: int
    pedido: int
    data: date
    hora: time
    vendedor: str | None
    cliente: str | None
    total: float
    perc_desconto: float
    valor_desconto: float
    valor_liquido: float
    situacao: str | None
