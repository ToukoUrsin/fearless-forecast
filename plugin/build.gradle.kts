import org.jetbrains.intellij.platform.gradle.IntelliJPlatformType
import org.jetbrains.intellij.platform.gradle.TestFrameworkType

plugins {
    id("org.jetbrains.intellij.platform") version "2.20.1"
    kotlin("jvm") version "2.4.21"
}

group = "gg.fearlessforecast"
version = "1.0.4"

val platformVersion = "2025.3.2"

kotlin {
    jvmToolchain(21)
}

repositories {
    mavenCentral()
    intellijPlatform {
        defaultRepositories()
    }
}

dependencies {
    intellijPlatform {
        intellijIdea(platformVersion)
        testFramework(TestFrameworkType.Platform)
        pluginVerifier()
    }
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.opentest4j:opentest4j:1.3.0")
}

intellijPlatform {
    buildSearchableOptions = false
    pluginConfiguration {
        id = "gg.fearlessforecast.draftlint"
        name = "Draft Linter"
        version = project.version.toString()
        ideaVersion {
            sinceBuild = "253"
        }
    }
    pluginVerification {
        ides {
            create(IntelliJPlatformType.IntellijIdea, platformVersion)
        }
    }
}

tasks.runIde {
    jvmArgumentProviders += CommandLineArgumentProvider {
        listOfNotNull(
            "-Didea.trust.all.projects=true",
            "-Dide.show.tips.on.startup.default.value=false",
            System.getenv("DRAFTLINT_BASE_URL")?.let { "-Ddraftlint.baseUrl=$it" },
        )
    }
}
