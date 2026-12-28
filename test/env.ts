// Imported before anything else: pretend to be hosted (every call to Bloxity goes to a fake in the tests).
process.env.BLOXITY_REPORT_TOKEN = "test-token";
process.env.BLOXITY_GAME_ID = "be-an-ant";
export {};
