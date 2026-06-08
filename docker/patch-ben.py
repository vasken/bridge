from pathlib import Path

config_path = Path("/opt/ben/src/config/default_api.conf")
gameapi_path = Path("/opt/ben/src/gameapi.py")

config = config_path.read_text()
for before, after in {
    "double_dummy = True": "double_dummy = False",
    "double_dummy_calculator = True": "double_dummy_calculator = False",
    "use_suitc = True": "use_suitc = False",
    "pimc_use_declaring = True": "pimc_use_declaring = False",
    "pimc_use_defending = True": "pimc_use_defending = False",
}.items():
    config = config.replace(before, after)
config_path.write_text(config)

gameapi = gameapi_path.read_text()
old = """from ddsolver.ddssolver import DDSSolver
dds_max_threads = configuration.getint('dds', 'dds_max_threads', fallback=0)
dds = DDSSolver(max_threads=dds_max_threads)
print(f"DDSSolver enabled. Version {dds.version()} Max threads {dds_max_threads}")"""
new = """try:
    from ddsolver.ddssolver import DDSSolver
    dds_max_threads = configuration.getint('dds', 'dds_max_threads', fallback=0)
    dds = DDSSolver(max_threads=dds_max_threads)
    print(f"DDSSolver enabled. Version {dds.version()} Max threads {dds_max_threads}")
except Exception as exc:
    dds = None
    print(f"DDSSolver disabled: {exc}")"""
if old not in gameapi:
    raise SystemExit("Expected DDSSolver startup block was not found")
gameapi_path.write_text(gameapi.replace(old, new))
