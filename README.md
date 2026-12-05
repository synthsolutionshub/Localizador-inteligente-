# Localizador Inteligente

Sistema de criação de links individuais para registrar acessos e apresentar informações aproximadas de localização por IP.

## Recursos

- Criação de links individuais.
- Registro de data e horário dos acessos.
- Estimativa regional baseada no endereço IP.
- Painel administrativo protegido por senha.
- Armazenamento dos registros em SQLite.
- Página 404 personalizada.

## Requisitos

- Node.js 20 ou superior.
- npm.

## Instalação

Execute: npm install

## Variáveis de ambiente

Configure na hospedagem:

- ADMIN_PASSWORD: senha forte do painel administrativo.
- BASE_URL: endereço HTTPS da aplicação.
- IP_HASH_SALT: chave aleatória para proteger identificadores de IP.
- TRUST_PROXY: configuração do proxy da hospedagem.

Nunca publique senhas ou chaves reais no GitHub.

## Inicialização

Execute: npm start

## Privacidade

A localização apresentada é uma estimativa baseada no IP e pode não corresponder à localização real da pessoa.

O sistema não utiliza GPS nem obtém localização exata do dispositivo.

Informe os visitantes sobre a coleta de dados e mantenha uma política de privacidade adequada.

## Hospedagem

O sistema pode ser hospedado em serviços compatíveis com Node.js.

Em produção, configure HTTPS e armazenamento persistente para o banco de dados.
