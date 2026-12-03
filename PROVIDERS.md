# Модели Kilo

- Serval — baidu/ernie-5.5-flash-preview:free
- Cheetah — liquid/lfm-3-1.7b:free
- Leopard — recursive/flint-v1.1:free
- Lion — particle-ai/particle-1:free

Текущую доступность, модальности и стоимость сервер проверяет по GET /models перед генерацией с кешем на пять минут. Запросы передаются на https://ai-gateway.kilo.ai/api/v1/chat/completions. При исчезновении модели или изменении цены доступ закрывается. Бесплатные поставщики могут ограничивать запросы и сохранять запросы и ответы.

[Каталог](https://ai-gateway.kilo.ai/api/v1/models) · [Условия бесплатного доступа](https://kilo.ai/docs/gateway/authentication)
