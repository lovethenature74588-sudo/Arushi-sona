plugins {
    alias(libs.plugins.android.application)
}

android {
    namespace = "com.arushi.assistant"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.arushi.assistant"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField(
            "String",
            "ARUSHI_APP_URL",
            "\"https://ais-pre-2b7ikgdc3rofsxoxksqrzc-207713786973.asia-northeast1.run.app\""
        )
    }

    val tempDebugKeystore = rootProject.file("debug.keystore")
    if (tempDebugKeystore.exists()) {
        signingConfigs {
            getByName("debug") {
                storeFile = tempDebugKeystore
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            }
        }
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
        debug {
            if (tempDebugKeystore.exists()) {
                signingConfig = signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
}
