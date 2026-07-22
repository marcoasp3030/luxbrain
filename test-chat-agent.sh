#!/bin/bash

# Script de teste para a função chat-agent
# Uso: ./test-chat-agent.sh [SEU_ACCESS_TOKEN]

echo "🧪 Teste da Função Chat Agent"
echo "================================"
echo ""

# Cores para output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Verificar se o token foi fornecido
if [ -z "$1" ]; then
    echo -e "${YELLOW}⚠️  Token de acesso não fornecido${NC}"
    echo ""
    echo "Como obter o token:"
    echo "1. Faça login no frontend"
    echo "2. Abra o DevTools (F12) → Console"
    echo "3. Execute: const { data: { session } } = await supabase.auth.getSession(); console.log(session.access_token)"
    echo ""
    echo "Uso: ./test-chat-agent.sh SEU_ACCESS_TOKEN"
    exit 1
fi

TOKEN=$1

# Substitua pelo seu project-ref do Supabase (ou defina a env var PROJECT_REF)
PROJECT_REF="${PROJECT_REF:-your-project-ref}"
FUNCTION_URL="https://${PROJECT_REF}.supabase.co/functions/v1/chat-agent"

echo "📡 Testando função em: ${FUNCTION_URL}"
echo ""

# Perguntas de teste
declare -a QUESTIONS=(
    "Quantos produtos eu tenho cadastrado no sistema hoje?"
    "Liste os produtos que estão em prejuízo"
    "Qual a margem média por categoria?"
    "Quais categorias existem no sistema?"
)

# Função para testar uma pergunta
test_question() {
    local question="$1"
    echo -e "${YELLOW}❓ Pergunta: ${question}${NC}"
    
    response=$(curl -s -w "\n%{http_code}" --location --request POST "${FUNCTION_URL}" \
        --header "Authorization: Bearer ${TOKEN}" \
        --header "Content-Type: application/json" \
        --data "{
            \"message\": \"${question}\",
            \"agentId\": \"especialista-custos-precos\"
        }")
    
    http_code=$(echo "$response" | tail -n1)
    body=$(echo "$response" | sed '$d')
    
    if [ "$http_code" -eq 200 ]; then
        echo -e "${GREEN}✅ Status: ${http_code}${NC}"
        echo "📝 Resposta:"
        echo "$body" | jq -r '.answer // .error // .' 2>/dev/null || echo "$body"
    else
        echo -e "${RED}❌ Status: ${http_code}${NC}"
        echo "📝 Erro:"
        echo "$body" | jq -r '.error // .' 2>/dev/null || echo "$body"
    fi
    
    echo ""
    echo "---"
    echo ""
}

# Executar testes
for question in "${QUESTIONS[@]}"; do
    test_question "$question"
    sleep 1  # Pequeno delay entre requisições
done

echo ""
echo "✅ Testes concluídos!"
echo ""
echo "💡 Dica: Verifique os logs da função Edge no Supabase Dashboard para mais detalhes"
