"""Extrae los datos intermedios desde los repositorios de referencia clonados:
- prevent_coefficients.json (tablas de coeficientes PREVENT desde sysdata.rda)
- prevent_percentiles.json (tablas de percentiles desde el .xlsx)
- who_country_region.json (mapeo pais -> region desde utils.R)

Ejecutar tras clonar los tres repos en reference-repos/ (ver README.md).
"""
import json
import os
import re

import openpyxl
import pyreadr

REFERENCE_DIR = os.environ.get("PSIQUIKAM_REFERENCE_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "reference-repos"))


def extract_prevent_coefficients() -> None:
    result = pyreadr.read_r(os.path.join(REFERENCE_DIR, "preventr", "R", "sysdata.rda"))
    out = {}
    for key in ["base_10yr", "uacr_10yr", "hba1c_10yr", "sdi_10yr", "full_10yr",
                "base_30yr", "uacr_30yr", "hba1c_30yr", "sdi_30yr", "full_30yr"]:
        df = result[key]
        rows = {}
        for i in range(df.shape[0]):
            label = str(df.iloc[i]["beta_coefficients"])
            rows[label] = {c: (None if df.iloc[i][c] != df.iloc[i][c] else float(df.iloc[i][c])) for c in df.columns[1:]}
        out[key] = rows
    with open(os.path.join(REFERENCE_DIR, "prevent_coefficients.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=1)
    print("prevent_coefficients.json escrito")


def extract_percentiles() -> None:
    wb = openpyxl.load_workbook(os.path.join(REFERENCE_DIR, "preventpercentiles", "prevent30Ypercentiles.xlsx"), data_only=True)
    data = {}
    for sheet in wb.sheetnames:
        ws = wb[sheet]
        rows = list(ws.values)
        header = [str(c) for c in rows[0]]
        records = [dict(zip(header, row)) for row in rows[1:]]
        data[sheet] = {"header": header, "rows": records}
    with open(os.path.join(REFERENCE_DIR, "prevent_percentiles.json"), "w", encoding="utf-8") as fh:
        json.dump(data, fh)
    print("prevent_percentiles.json escrito")


def extract_country_region() -> None:
    utils_src = open(os.path.join(REFERENCE_DIR, "WHORiskCalculator", "R", "utils.R"), encoding="utf-8").read()
    mapping = dict(re.findall(r'"([A-Z]{3})"\s*=\s*"([a-z_]+)"', utils_src))
    with open(os.path.join(REFERENCE_DIR, "who_country_region.json"), "w", encoding="utf-8") as fh:
        json.dump(mapping, fh, indent=0)
    print(f"who_country_region.json escrito ({len(mapping)} paises)")


if __name__ == "__main__":
    extract_prevent_coefficients()
    extract_percentiles()
    extract_country_region()
