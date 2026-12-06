@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo  Avanço Licitações - coletando compras com proposta em aberto (Brasil todo)
echo  Pode levar de 10 a 30 minutos. Nao feche esta janela.
echo ============================================================
python collector\pncp_collector.py --modo abertas
echo.
echo Terminou. Volte ao site e aperte Ctrl+F5 para ver os dados.
pause
