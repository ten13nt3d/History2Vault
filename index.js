import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { runPipeline } from "./src/pipeline.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fileArg = process.argv[2];
if (!fileArg) {
  console.log("Uso: node index.js conversations.json");
  process.exit(1);
}

const inputPath = path.isAbsolute(fileArg) ? fileArg : path.join(__dirname, fileArg);
if (!fs.existsSync(inputPath)) {
  console.error("No se ha encontrado el archivo:", inputPath);
  process.exit(1);
}

(async () => {
  try {
    const result = await runPipeline(inputPath);
    console.log("\n=== Resumen Vault ===");
    console.log(result.summary);
    const vault = result.vaultStructure;
    const outputRoot = path.join(__dirname, "output-vault");
    fs.mkdirSync(outputRoot, { recursive: true });
    for (const [folder, files] of Object.entries(vault)) {
      const folderPath = path.join(outputRoot, folder);
      fs.mkdirSync(folderPath, { recursive: true });
      for (const [filename, content] of Object.entries(files)) {
        const filePath = path.join(folderPath, filename);
        fs.writeFileSync(filePath, content, "utf8");
      }
    }
    console.log("\nVault generado en:", outputRoot);
  } catch (err) {
    console.error("Error en el pipeline:", err.message || err);
    process.exit(1);
  }
})();
