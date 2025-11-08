// Imports do Firebase (Módulos ESM)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { 
    getAuth, 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut, 
    onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    getDatabase, 
    ref, 
    push, 
    get, 
    set, 
    remove,
    onValue,
    query,
    orderByChild,
    limitToLast
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

// COLE SEU firebaseConfig AQUI
const firebaseConfig = {
  apiKey: "AIzaSyB8JAdqtTuey27p0Objsmu-RxCogiSccJI",
  authDomain: "iot-monitor-ppgt.firebaseapp.com",
  databaseURL: "https://iot-monitor-ppgt-default-rtdb.firebaseio.com",
  projectId: "iot-monitor-ppgt",
  storageBucket: "iot-monitor-ppgt.firebasestorage.app",
  messagingSenderId: "382381867431",
  appId: "1:382381867431:web:e42f2c1385b87f61d63682"
};

// --- INICIALIZAÇÃO ---
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

// Variáveis globais
let currentUserId = null;
let currentDeviceList = {}; // Armazena os dispositivos carregados
let deviceModalInstance = null;
let editDeviceModalInstance = null;
let currentOpenDeviceId = null;
let dataPageSize = 10; // Quantos itens carregar por vez no "Ver Mais"
let lastTimestampLoaded = null; // Para paginação

// --- REFERÊNCIAS DO DOM ---
const authSection = document.getElementById("auth-section");
const appSection = document.getElementById("app-section");
const navUserControls = document.getElementById("nav-user-controls");
const userEmailDisplay = document.getElementById("user-email-display");
const loadingDevices = document.getElementById("loading-devices");
const devicesList = document.getElementById("devices-list");
const provisionFeedback = document.getElementById("provision-feedback");
const authFeedback = document.getElementById("auth-feedback");

// Modais
const modalDeviceName = document.getElementById("modal-device-name");
const entityList = document.getElementById("entity-list");
const dataTableBody = document.getElementById("data-table-body");
const loadingData = document.getElementById("loading-data");
const mqttInfoContainer = document.getElementById("mqtt-info-container");

// --- GERENCIAMENTO DE AUTENTICAÇÃO ---

// Observador de estado de autenticação (principal)
onAuthStateChanged(auth, (user) => {
    if (user) {
        // Usuário está logado
        currentUserId = user.uid;
        userEmailDisplay.textContent = user.email;
        
        // Exibe o app e oculta o login
        appSection.style.display = "block";
        navUserControls.style.display = "block";
        authSection.style.display = "none";
        
        // Carrega os dispositivos do usuário
        loadDevices();
    } else {
        // Usuário está deslogado
        currentUserId = null;
        
        // Exibe o login e oculta o app
        appSection.style.display = "none";
        navUserControls.style.display = "none";
        authSection.style.display = "block";
        
        // Limpa a lista de dispositivos
        devicesList.innerHTML = "";
        currentDeviceList = {};
    }
});

// Registrar
document.getElementById("form-register").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = document.getElementById("register-email").value;
    const pass = document.getElementById("register-senha").value;

    createUserWithEmailAndPassword(auth, email, pass)
        .then(() => {
            showAuthFeedback("Conta criada com sucesso! Faça o login.", "success");
            toggleAuthCards(); // Mostra o card de login
        })
        .catch(err => showAuthFeedback(err.message, "danger"));
});

// Login
document.getElementById("form-login").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = document.getElementById("login-email").value;
    const pass = document.getElementById("login-senha").value;

    signInWithEmailAndPassword(auth, email, pass)
        .catch(err => showAuthFeedback(err.message, "danger"));
});

// Logout
document.getElementById("btn-logout").addEventListener("click", () => {
    signOut(auth);
});

// --- GERENCIAMENTO DE DISPOSITIVOS (CRUD) ---

// (C)reate - Provisionar dispositivo
document.getElementById("form-provisionar").addEventListener("submit", async (e) => {
    e.preventDefault();
    
    const device = {
        name: document.getElementById("device-name").value,
        mqttUser: document.getElementById("device-mqtt-user").value,
        mqttPass: document.getElementById("device-mqtt-pass").value,
        entities: {} // Inicia sem entidades (sensores)
    };

    try {
        const devicesRef = ref(db, `devices/${currentUserId}`);
        await push(devicesRef, device);
        showProvisionFeedback("Dispositivo provisionado com sucesso!", "success");
        document.getElementById("form-provisionar").reset();
        // A função 'loadDevices' vai atualizar a lista automaticamente
    } catch (err) {
        showProvisionFeedback(err.message, "danger");
    }
});

// (R)ead - Carregar dispositivos
function loadDevices() {
    if (!currentUserId) return;
    
    loadingDevices.style.display = "block";
    const devicesRef = ref(db, `devices/${currentUserId}`);

    // onValue escuta por mudanças em tempo real (C, U, D)
    onValue(devicesRef, (snapshot) => {
        devicesList.innerHTML = "";
        currentDeviceList = snapshot.val() || {};
        
        if (Object.keys(currentDeviceList).length === 0) {
            devicesList.innerHTML = "<p class='text-muted'>Nenhum dispositivo provisionado ainda.</p>";
        } else {
            // Renderiza os cards
            for (const deviceId in currentDeviceList) {
                const device = currentDeviceList[deviceId];
                const card = `
                    <div class="col">
                        <div class="card shadow-sm card-device">
                            <div class="card-body">
                                <div class="d-flex justify-content-between align-items-start">
                                    <h5 class="card-title mb-0">${device.name}</h5>
                                    <div>
                                        <button class="btn btn-sm btn-outline-warning me-2 btn-edit-device" data-id="${deviceId}">
                                            <i class="bi bi-pencil"></i>
                                        </button>
                                        <button class="btn btn-sm btn-outline-danger btn-delete-device" data-id="${deviceId}">
                                            <i class="bi bi-trash"></i>
                                        </button>
                                    </div>
                                </div>
                                <p class="card-text text-muted small">Usuário MQTT: ${device.mqttUser}</p>
                                <!-- ATUALIZAÇÃO: Exibe o Device ID -->
                                <p class="card-text text-muted small" style="word-break: break-all;">
                                    Device ID: <code>${deviceId}</code>
                                </p>
                                <button class="btn btn-primary btn-sm btn-view-device" data-id="${deviceId}" data-bs-toggle="modal" data-bs-target="#deviceModal">
                                    Ver Monitoramento <i class="bi bi-graph-up"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                `;
                devicesList.innerHTML += card;
            }
        }
        loadingDevices.style.display = "none";
    });
}

// (U)pdate - Editar dispositivo
document.getElementById("form-edit-device").addEventListener("submit", async (e) => {
    e.preventDefault();
    const deviceId = document.getElementById("edit-device-id").value;
    
    const updatedDevice = {
        name: document.getElementById("edit-device-name").value,
        mqttUser: document.getElementById("edit-device-mqtt-user").value,
        mqttPass: document.getElementById("edit-device-mqtt-pass").value,
        // Mantém as entidades existentes
        entities: currentDeviceList[deviceId].entities || {}
    };

    try {
        const deviceRef = ref(db, `devices/${currentUserId}/${deviceId}`);
        await set(deviceRef, updatedDevice);
        editDeviceModalInstance.hide();
    } catch (err) {
        console.error("Erro ao atualizar dispositivo:", err);
    }
});

// (D)elete - Deletar dispositivo
devicesList.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-delete-device");
    if (btn) {
        const deviceId = btn.dataset.id;
        if (confirm("Tem certeza que deseja deletar este dispositivo e todos os seus dados?")) {
            try {
                // Deleta o dispositivo e os dados associados
                await remove(ref(db, `devices/${currentUserId}/${deviceId}`));
                await remove(ref(db, `data/${currentUserId}/${deviceId}`));
                // A lista será atualizada pelo listener 'onValue'
            } catch (err) {
                console.error("Erro ao deletar:", err);
            }
        }
    }
});


// --- GERENCIAMENTO DE ENTIDADES (SENSORES) ---

// (C)reate - Adicionar entidade
document.getElementById("form-add-entity").addEventListener("submit", async (e) => {
    e.preventDefault();
    const deviceId = document.getElementById("entity-device-id").value;
    const entityName = document.getElementById("entity-name").value;
    const entityUnit = document.getElementById("entity-unit").value;

    const entity = { name: entityName, unit: entityUnit };

    try {
        // Salva a entidade dentro do nó do dispositivo
        const entityRef = ref(db, `devices/${currentUserId}/${deviceId}/entities`);
        await push(entityRef, entity);
        document.getElementById("form-add-entity").reset();
        // O modal será atualizado pelo 'onValue' no 'loadDevices' -> 'openDeviceModal'
    } catch (err) {
        console.error("Erro ao adicionar entidade:", err);
    }
});

// (R)ead - Listar entidades (feito no 'openDeviceModal')

// (D)elete - Deletar entidade
entityList.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-delete-entity");
    if (btn) {
        const entityId = btn.dataset.id;
        if (confirm("Tem certeza que deseja deletar esta entidade?")) {
            try {
                const entityRef = ref(db, `devices/${currentUserId}/${currentOpenDeviceId}/entities/${entityId}`);
                await remove(entityRef);
            } catch (err) {
                console.error("Erro ao deletar entidade:", err);
            }
        }
    }
});


// --- MODAL E VISUALIZAÇÃO DE DADOS ---

// Abrir Modal de Edição
devicesList.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-edit-device");
    if (btn) {
        const deviceId = btn.dataset.id;
        const device = currentDeviceList[deviceId];
        
        document.getElementById("edit-device-id").value = deviceId;
        document.getElementById("edit-device-name").value = device.name;
        document.getElementById("edit-device-mqtt-user").value = device.mqttUser;
        document.getElementById("edit-device-mqtt-pass").value = device.mqttPass;
        
        editDeviceModalInstance.show();
    }
});

// Abrir Modal de Monitoramento
devicesList.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-view-device");
    if (btn) {
        const deviceId = btn.dataset.id;
        openDeviceModal(deviceId);
    }
});

function openDeviceModal(deviceId) {
    currentOpenDeviceId = deviceId;
    const device = currentDeviceList[deviceId];

    // Popula o modal
    modalDeviceName.textContent = `Monitoramento: ${device.name}`;
    document.getElementById("entity-device-id").value = deviceId;
    
    // Lista as entidades
    entityList.innerHTML = "";
    if (device.entities) {
        Object.keys(device.entities).forEach(entityId => {
            const entity = device.entities[entityId];
            entityList.innerHTML += `
                <li class="list-group-item d-flex justify-content-between align-items-center">
                    <div>
                        ${entity.name} (${entity.unit})
                        <!-- ATUALIZAÇÃO: Exibe o Entity ID -->
                        <small class="text-muted d-block">Entity ID: <code>${entityId}</code></small>
                    </div>
                    <button class="btn btn-danger btn-sm btn-delete-entity" data-id="${entityId}">
                        <i class="bi bi-trash"></i>
                    </button>
                </li>
            `;
        });
    } else {
        entityList.innerHTML = "<li class='list-group-item text-muted'>Nenhuma entidade provisionada.</li>";
    }

    // Popula as informações de Tópico MQTT
    const userTopic = `iot/${currentUserId}`;
    mqttInfoContainer.innerHTML = `
        <p class="mb-1"><strong>Tópico MQTT (Wildcard):</strong> <code>${userTopic}/#</code></p>
        <p class="mb-1"><strong>UserID (para o tópico):</strong> <code>${currentUserId}</code></p>
        <p>Para publicar dados, seu dispositivo deve enviar para um tópico no formato:<br>
           <code>iot/UserID/DeviceID/EntityID</code>
        </p>
        <h6>Exemplos de Tópicos para este Dispositivo:</h6>
    `;

    if (device.entities && Object.keys(device.entities).length > 0) {
        mqttInfoContainer.innerHTML += `<ul class="list-unstyled">`;
        Object.keys(device.entities).forEach(entityId => {
             const entityName = device.entities[entityId].name;
             mqttInfoContainer.innerHTML += `
                <li>
                    <strong>${entityName}:</strong> 
                    <code>${userTopic}/${deviceId}/${entityId}</code>
                </li>
            `;
        });
        mqttInfoContainer.innerHTML += `</ul>`;
    } else {
        mqttInfoContainer.innerHTML += `<p class="text-muted small">Adicione uma entidade para ver um exemplo de tópico.</p>`;
    }


    // Carrega os dados (primeira página)
    dataTableBody.innerHTML = "";
    dataPageSize = 10; // Reseta para 10 itens
    lastTimestampLoaded = null; // Reseta a paginação
    loadMonitoringData(deviceId);
    
    deviceModalInstance.show();
}

// Carregar Dados de Monitoramento (com paginação)
async function loadMonitoringData(deviceId) {
    loadingData.style.display = "block";
    
    // Define a referência para os dados deste dispositivo
    const dataRef = ref(db, `data/${currentUserId}/${deviceId}`);

    try {
        // Busca todos os dados (ou use onValue para tempo real)
        const snapshot = await get(dataRef);
        const data = snapshot.val();
        
        if (!data) {
            dataTableBody.innerHTML = "<tr><td colspan='3' class='text-muted text-center'>Nenhum dado recebido ainda.</td></tr>";
            loadingData.style.display = "none";
            return;
        }

        // Converte o objeto em array e ordena por timestamp (mais novo primeiro)
        const dataArray = Object.entries(data).map(([key, value]) => ({
            id: key,
            ...value
        }));
        
        const sortedData = dataArray.sort((a, b) => b.timestamp - a.timestamp);
        
        // Limita aos N mais recentes
        const displayData = sortedData.slice(0, dataPageSize);
        
        // Atualiza o último timestamp
        if (displayData.length > 0) {
            lastTimestampLoaded = displayData[displayData.length - 1].timestamp;
        }

        // Limpa a tabela antes de renderizar
        dataTableBody.innerHTML = "";
        
        // Renderiza a tabela
        displayData.forEach(entry => {
            // Busca o nome da entidade
            const entityName = currentDeviceList[deviceId]?.entities?.[entry.entityId]?.name || entry.entityId;
            const entityUnit = currentDeviceList[deviceId]?.entities?.[entry.entityId]?.unit || "";
            
            dataTableBody.innerHTML += `
                <tr>
                    <td>${new Date(entry.timestamp).toLocaleString('pt-BR')}</td>
                    <td>${entityName}</td>
                    <td>${entry.value} ${entityUnit}</td>
                </tr>
            `;
        });
        
    } catch (err) {
        console.error("Erro ao carregar dados:", err);
        dataTableBody.innerHTML = "<tr><td colspan='3' class='text-danger text-center'>Erro ao carregar dados. Veja o console.</td></tr>";
    } finally {
        loadingData.style.display = "none";
    }
}

// Botão "Ver Mais" (simplificado)
document.getElementById("btn-ver-mais").addEventListener("click", () => {
    // Aumenta o tamanho da página e recarrega
    dataPageSize += 10;
    loadMonitoringData(currentOpenDeviceId);
});

// Botão "Zerar Leituras"
document.getElementById("btn-zerar-leituras").addEventListener("click", async () => {
    if (!currentOpenDeviceId) return;
    
    const device = currentDeviceList[currentOpenDeviceId];
    const confirmMsg = `Tem certeza que deseja ZERAR todas as leituras do dispositivo "${device.name}"?\n\nEsta ação não pode ser desfeita!`;
    
    if (confirm(confirmMsg)) {
        try {
            // Mostra loading
            loadingData.style.display = "block";
            dataTableBody.innerHTML = "<tr><td colspan='3' class='text-muted text-center'>Removendo dados...</td></tr>";
            
            // Remove todos os dados deste dispositivo
            const dataRef = ref(db, `data/${currentUserId}/${currentOpenDeviceId}`);
            await remove(dataRef);
            
            // Atualiza a interface
            dataTableBody.innerHTML = "<tr><td colspan='3' class='text-success text-center'>Leituras zeradas com sucesso!</td></tr>";
            
            // Após 2 segundos, mostra a mensagem padrão
            setTimeout(() => {
                dataTableBody.innerHTML = "<tr><td colspan='3' class='text-muted text-center'>Nenhum dado recebido ainda.</td></tr>";
                loadingData.style.display = "none";
            }, 2000);
            
        } catch (err) {
            console.error("Erro ao zerar leituras:", err);
            dataTableBody.innerHTML = "<tr><td colspan='3' class='text-danger text-center'>Erro ao zerar leituras. Tente novamente.</td></tr>";
            loadingData.style.display = "none";
        }
    }
});


// --- INICIALIZAÇÃO E UTILITÁRIOS ---

// Inicializa os Modais do Bootstrap
document.addEventListener("DOMContentLoaded", () => {
    deviceModalInstance = new bootstrap.Modal(document.getElementById('deviceModal'));
    editDeviceModalInstance = new bootstrap.Modal(document.getElementById('editDeviceModal'));
});

// Feedback de autenticação
function showAuthFeedback(message, type) {
    authFeedback.innerHTML = `<div class="alert alert-${type}">${message}</div>`;
    setTimeout(() => { authFeedback.innerHTML = ""; }, 3000);
}

// Feedback de provisionamento
function showProvisionFeedback(message, type) {
    provisionFeedback.innerHTML = `<div class="alert alert-${type}">${message}</div>`;
    setTimeout(() => { provisionFeedback.innerHTML = ""; }, 3000);
}

// Alternar entre login e registro
function toggleAuthCards() {
    const loginCard = document.getElementById("login-card");
    const registerCard = document.getElementById("register-card");
    if (loginCard.style.display === "none") {
        loginCard.style.display = "block";
        registerCard.style.display = "none";
    } else {
        loginCard.style.display = "none";
        registerCard.style.display = "block";
    }
}
document.getElementById("show-register").addEventListener("click", toggleAuthCards);
document.getElementById("show-login").addEventListener("click", toggleAuthCards);