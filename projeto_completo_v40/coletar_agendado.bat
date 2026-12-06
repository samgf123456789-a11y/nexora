@echo off
rem Avanço Licitações - coleta para rodar sozinha no Agendador de Tarefas do Windows (sem janelas e sem "pause").
rem O resultado de cada execucao fica em coleta_log.txt, nesta mesma pasta.
chcp 65001 >nul
cd /d "%~dp0"
echo ===== %date% %time% ===== >> coleta_log.txt
python collector\pncp_collector.py --modo abertas >> coleta_log.txt 2>&1
echo Terminou com codigo %errorlevel% >> coleta_log.txt
