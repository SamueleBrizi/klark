plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Il numero di build arriva da GitHub Actions: ogni compilazione ha una versione più alta,
// così l'APK nuovo si installa sopra quello vecchio senza perdere i dati.
val runNumber = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "it.klark.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "it.klark.app"
        minSdk = 27
        targetSdk = 34
        versionCode = runNumber
        versionName = "1.0.$runNumber"
        // solo telefoni moderni a 64 bit (come il Galaxy A34): APK molto più leggero
        ndk { abiFilters += listOf("arm64-v8a") }
    }

    // Chiave fissa (inclusa nel progetto) così gli aggiornamenti non richiedono di disinstallare.
    signingConfigs {
        create("klark") {
            storeFile = file("klark.keystore")
            storePassword = "klarkklark"
            keyAlias = "klark"
            keyPassword = "klarkklark"
        }
    }

    buildTypes {
        getByName("debug") {
            signingConfig = signingConfigs.getByName("klark")
        }
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("klark")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.webkit:webkit:1.11.0")
    // Vosk: riconoscimento vocale offline per la parola di attivazione "Klark"
    implementation("net.java.dev.jna:jna:5.13.0@aar")
    implementation("com.alphacephei:vosk-android:0.3.47@aar")
    // Cervello IA sul telefono (modello scaricato a parte, facoltativo)
    implementation("com.google.mediapipe:tasks-genai:0.10.24")
    // Voci neurali offline (Piper/VITS): libreria sherpa-onnx scaricata dalla CI in app/libs
    implementation(files("libs/sherpa-onnx.aar"))
    // per installare le voci scaricate (.tar.bz2)
    implementation("org.apache.commons:commons-compress:1.26.2")
}
