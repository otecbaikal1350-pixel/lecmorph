// Конфигурация адреса бэкенда LecMorph.
//
// Как это работает:
// - При локальном запуске (http://localhost:8080/) или на своём VPS сайт
//   автоматически использует тот же сервер, с которого открыт (githubPagesApiBase игнорируется).
// - При открытии сайта на GitHub Pages (https://<ник>.github.io/...) сайт
//   автоматически отправляет API-запросы на адрес из githubPagesApiBase ниже.
window.LECMORPH_CONFIG = {
  // Вставьте сюда HTTPS-адрес вашего туннеля (CloudPub / Tuna / VPS) без слэша в конце,
  // например: "https://lecmorph.cloudpub.ru"
  githubPagesApiBase: "",
};
