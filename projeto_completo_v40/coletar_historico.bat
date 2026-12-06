@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo  Avanço Licitações - somando compras publicadas nos ultimos 30 dias
echo  (serve para a pesquisa de produtos ter mais referencia)
echo  Os dados sao ACRESCENTADOS aos que ja existem.
echo ============================================================
python collector\pncp_collector.py --modo publicacao --dias 30 --acrescentar
echo.
echo Terminou. Volte ao site e aperte Ctrl+F5 para ver os dados.
pause
