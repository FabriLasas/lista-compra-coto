/**
 * Compila el APK completo:
 *   1) build de produccion de Angular
 *   2) sync de Capacitor -> android/
 *   3) gradle assembleDebug
 * y deja el .apk en la raiz del proyecto como ListaCompraCoto.apk
 *
 * Uso: npm run apk
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const isWin = process.platform === 'win32';

/** Busca un JDK usable: el que ya este configurado, o los que instala Android Studio. */
function findJavaHome() {
  const candidates = [
    process.env['JAVA_HOME'],
    join(process.env['LOCALAPPDATA'] || '', 'Programs', 'Android Studio', 'jbr'),
    'C:\\Program Files\\Android\\Android Studio\\jbr',
    'C:\\Program Files\\Android\\openjdk\\jdk-21.0.8',
  ].filter(Boolean);
  for (const c of candidates) {
    const bin = join(c, 'bin', isWin ? 'java.exe' : 'java');
    if (existsSync(bin)) return c;
  }
  return null;
}

function findAndroidSdk() {
  const candidates = [
    process.env['ANDROID_HOME'],
    process.env['ANDROID_SDK_ROOT'],
    join(process.env['LOCALAPPDATA'] || '', 'Android', 'Sdk'),
    join(process.env['HOME'] || '', 'Android', 'Sdk'),
    join(process.env['HOME'] || '', 'Library', 'Android', 'sdk'),
  ].filter(Boolean);
  return candidates.find((c) => existsSync(c)) || null;
}

const javaHome = findJavaHome();
const sdk = findAndroidSdk();

if (!javaHome) {
  console.error('\nNo encontre un JDK. Instala Android Studio o defini JAVA_HOME.\n');
  process.exit(1);
}
if (!sdk) {
  console.error('\nNo encontre el SDK de Android. Defini ANDROID_HOME.\n');
  process.exit(1);
}

const env = {
  ...process.env,
  JAVA_HOME: javaHome,
  ANDROID_HOME: sdk,
  ANDROID_SDK_ROOT: sdk,
};

function run(cmd, args, cwd) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { cwd: cwd || root, env, stdio: 'inherit', shell: isWin });
}

console.log(`JDK : ${javaHome}`);
console.log(`SDK : ${sdk}`);

console.log('\n== 1/3 Build de Angular (produccion) ==');
run('npx', ['ng', 'build', '--configuration', 'production']);

console.log('\n== 2/3 Sync de Capacitor ==');
if (!existsSync(join(root, 'android'))) run('npx', ['cap', 'add', 'android']);
run('npx', ['cap', 'sync', 'android']);

console.log('\n== 3/3 Compilando APK con Gradle ==');
const androidDir = join(root, 'android');
// ruta absoluta: cmd.exe no siempre resuelve un .bat del directorio actual
run(join(androidDir, isWin ? 'gradlew.bat' : 'gradlew'), ['assembleDebug'], androidDir);

const src = join(root, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
if (!existsSync(src)) {
  console.error('\nGradle termino pero no encuentro el APK en ' + src);
  process.exit(1);
}
const dest = join(root, 'ListaCompraCoto.apk');
copyFileSync(src, dest);

const mb = (statSync(dest).size / 1024 / 1024).toFixed(1);
console.log(`\nListo: ${dest}  (${mb} MB)`);
