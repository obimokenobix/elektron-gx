plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val voltVersion: String = (project.findProperty("voltVersion") as String?) ?: "4.7.1"
val ks = System.getenv("VOLT_KEYSTORE")

android {
    namespace = "at.elektron.volt"
    compileSdk = 35
    defaultConfig {
        applicationId = "at.elektron.volt"
        minSdk = 26
        targetSdk = 35
        versionName = voltVersion
        // 4.7.1 → 40701
        versionCode = voltVersion.split(".").map { it.toInt() }.let { it[0] * 10000 + it[1] * 100 + it.getOrElse(2) { 0 } }
    }
    signingConfigs {
        create("volt") {
            if (ks != null) {
                storeFile = file(ks)
                storePassword = System.getenv("VOLT_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("VOLT_KEY_ALIAS") ?: "volt"
                keyPassword = System.getenv("VOLT_KEYSTORE_PASSWORD")
                storeType = "PKCS12"
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("volt")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
