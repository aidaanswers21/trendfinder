import { handleCron } from "./controllers/cron"
import { runSDRPipeline } from "./sdr/controllers/sdrController"
import cron from 'node-cron';
import dotenv from 'dotenv';

dotenv.config();

// --- Trend Monitoring (existing) ---
// Runs daily at 5 PM UTC
cron.schedule(`0 17 * * *`, async () => {
  console.log(`Starting process to generate draft...`);
  await handleCron();
});

// --- AI SDR Outreach Pipeline ---
// Runs daily at 9 AM UTC (adjust to your target timezone)
cron.schedule(`0 9 * * *`, async () => {
  console.log(`Starting AI SDR pipeline...`);
  await runSDRPipeline();
});

// Manual run: uncomment to test
// async function main() {
//   await runSDRPipeline();
// }
// main();