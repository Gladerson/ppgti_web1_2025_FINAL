import paho.mqtt.client as mqtt
import firebase_admin
from firebase_admin import credentials
from firebase_admin import db
import time
import json

# --- CONFIGURAÇÃO ---
# 1. Obtenha seu "serviceAccountKey.json" no Firebase
#    (Configurações do Projeto > Contas de Serviço > Gerar nova chave privada)
#    Coloque o arquivo na mesma pasta que este script.
cred = credentials.Certificate("serviceAccountKey.json")

# 2. Obtenha a URL do seu Realtime Database
#    (Realtime Database > Dados > Copie a URL (ex: https://meu-projeto-default-rtdb.firebaseio.com/))
FIREBASE_DB_URL = 'https://iot-monitor-ppgt-default-rtdb.firebaseio.com/'

# 3. Configure seu Broker MQTT. 
#    Use um broker público como 'test.mosquitto.org' para testes,
#    ou use o seu próprio (ex: HiveMQ, Mosquitto local)
MQTT_BROKER = 'test.mosquitto.org'
MQTT_PORT = 1883

# Tópico MQTT "coringa" para escutar. 
# Vamos escutar tudo que começar com "iot/"
MQTT_TOPIC = "iot/#"
# --- FIM DA CONFIGURAÇÃO ---

# Inicializa o Firebase Admin
try:
    firebase_admin.initialize_app(cred, {
        'databaseURL': FIREBASE_DB_URL
    })
    print("Firebase Admin SDK inicializado com sucesso.")
except ValueError as e:
    print(f"Erro ao inicializar Firebase (provavelmente já foi inicializado): {e}")

# Função chamada quando o cliente se conecta ao broker
def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print(f"Conectado ao Broker MQTT! ({MQTT_BROKER})")
        # Se inscreve no tópico coringa
        client.subscribe(MQTT_TOPIC)
        print(f"Inscrito no tópico: {MQTT_TOPIC}")
    else:
        print(f"Falha ao conectar, código de retorno: {rc}")

# Função chamada quando uma mensagem é recebida
def on_message(client, userdata, msg):
    try:
        topic = msg.topic
        payload = msg.payload.decode('utf-8')
        
        print(f"\nMensagem recebida!")
        print(f"  Tópico: {topic}")
        print(f"  Payload: {payload}")

        # Lógica para "quebrar" o tópico
        # Formato esperado: "iot/UID/DeviceID/EntityID"
        parts = topic.split('/')
        
        if len(parts) == 4 and parts[0] == 'iot':
            uid = parts[1]
            device_id = parts[2]
            entity_id = parts[3]

            # Converte o payload para float (se possível)
            try:
                value = float(payload)
            except ValueError:
                value = payload # Salva como string se não for número

            # Cria o objeto de dados
            data = {
                'entityId': entity_id,
                'value': value,
                'timestamp': int(time.time() * 1000) # Timestamp em milissegundos
            }
            
            # Define o caminho no Firebase
            # /data/{uid}/{device_id}
            firebase_path = f'data/{uid}/{device_id}'
            
            # Envia para o Firebase usando push() para criar um ID único
            db.reference(firebase_path).push(data)
            
            print(f"  -> Dados salvos no Firebase em: {firebase_path}")

        else:
            print(f"  -> Tópico ignorado (não segue o padrão 'iot/UID/DeviceID/EntityID')")

    except Exception as e:
        print(f"Erro ao processar mensagem: {e}")

# Configura e inicia o cliente MQTT
client = mqtt.Client()
client.on_connect = on_connect
client.on_message = on_message

try:
    client.connect(MQTT_BROKER, MQTT_PORT, 60)
except Exception as e:
    print(f"Não foi possível conectar ao broker MQTT: {e}")
    print("Verifique o endereço do broker ou sua conexão com a internet.")
    exit()

# Loop infinito para manter o script rodando e escutando
print("Iniciando loop do cliente MQTT. Pressione CTRL+C para sair.")
client.loop_forever()