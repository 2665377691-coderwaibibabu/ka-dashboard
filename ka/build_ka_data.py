#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
build_ka_data.py — 从 Excel/CSV 生成 ka_data.js
用法:
    python build_ka_data.py --input 原始数据.xlsx --output ka_data.js
    python build_ka_data.py --input 原始数据.csv  --output ka_data.js

输入文件格式要求（列名需严格匹配）:
    总部 | 类型 | 销售区 | 省份 | 产品 | 购进_202601 | 购进_202602 | ... | 购进_202605 | 纯销_202601 | 纯销_202602 | ... | 纯销_202605
"""

import argparse
import json
import sys
from pathlib import Path
from datetime import datetime

# 尝试导入 pandas / openpyxl，给出友好提示
try:
    import pandas as pd
except ImportError:
    print("[错误] 缺少 pandas 库，请先安装：")
    print("  pip install pandas openpyxl")
    sys.exit(1)


def parse_args():
    parser = argparse.ArgumentParser(description="从 Excel/CSV 生成 KA 看板数据文件 ka_data.js")
    parser.add_argument("--input", "-i", required=True, help="输入文件路径 (.xlsx 或 .csv)")
    parser.add_argument("--output", "-o", default="ka_data.js", help="输出文件路径 (默认: ka_data.js)")
    parser.add_argument("--period", "-p", default=None, help="数据期间描述 (如: 2026年1-6月)，默认从文件名推断")
    return parser.parse_args()


def read_data(input_path: str) -> pd.DataFrame:
    """读取 Excel 或 CSV 文件"""
    path = Path(input_path)
    if not path.exists():
        raise FileNotFoundError(f"找不到文件: {input_path}")

    if path.suffix.lower() in (".xlsx", ".xls"):
        df = pd.read_excel(input_path, engine="openpyxl")
    elif path.suffix.lower() == ".csv":
        df = pd.read_csv(input_path, encoding="utf-8")
    else:
        raise ValueError(f"不支持的文件格式: {path.suffix}，请使用 .xlsx 或 .csv")

    print(f"[信息] 成功读取数据: {len(df)} 行 × {len(df.columns)} 列")
    return df


def validate_columns(df: pd.DataFrame):
    """验证必需的列是否存在"""
    required = ["总部", "类型", "销售区", "省份", "产品"]
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise ValueError(f"缺少必需列: {missing}\n当前列名: {list(df.columns)}")

    # 自动识别月份列
    pur_cols = sorted([c for c in df.columns if c.startswith("购进_")])
    sal_cols = sorted([c for c in df.columns if c.startswith("纯销_")])

    if not pur_cols:
        raise ValueError("找不到购进数据列，列名应以 '购进_' 开头 (如: 购进_202601)")
    if not sal_cols:
        raise ValueError("找不到纯销数据列，列名应以 '纯销_' 开头 (如: 纯销_202601)")
    if len(pur_cols) != len(sal_cols):
        raise ValueError(f"购进列数({len(pur_cols)}) 与 纯销列数({len(sal_cols)}) 不匹配")

    print(f"[信息] 检测到月份列: {[c.split('_')[1] for c in pur_cols]}")
    return pur_cols, sal_cols


def build_ka_data(df: pd.DataFrame, pur_cols: list, sal_cols: list) -> dict:
    """构建 KA_DATA 数据结构"""
    months = [c.split("_")[1] for c in pur_cols]  # ['202601', '202602', ...]
    month_labels = [f"{int(m[4:])}月" for m in months]

    records = []
    for _, row in df.iterrows():
        # 读取月度数据
        pur_arr = [float(row[c]) if pd.notna(row[c]) else 0.0 for c in pur_cols]
        sal_arr = [float(row[c]) if pd.notna(row[c]) else 0.0 for c in sal_cols]

        # 计算合计
        pur_total = round(sum(pur_arr), 2)
        sal_total = round(sum(sal_arr), 2)

        record = {
            "总部": str(row["总部"]),
            "类型": str(row["类型"]),
            "销售区": str(row["销售区"]),
            "省份": str(row["省份"]),
            "产品": str(row["产品"]),
            "购进": pur_arr,
            "纯销": sal_arr,
            "购进合计": pur_total,
            "纯销合计": sal_total,
            "购进量": float(row["购进量"]) if "购进量" in df.columns and pd.notna(row["购进量"]) else 0.0,
            "纯销量": float(row["纯销量"]) if "纯销量" in df.columns and pd.notna(row["纯销量"]) else 0.0,
        }
        records.append(record)

    # 元数据
    meta = {
        "生成时间": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "数据期间": f"{months[0][:4]}年{int(months[0][4:])}-{int(months[-1][4:])}月",
        "月份": months,
        "事实行数": len(records),
        "总部数": len(df["总部"].unique()),
        "产品大类数": len(df["产品"].unique()),
        "销售区数": len(df["销售区"].unique()),
        "购进合计": round(sum(r["购进合计"] for r in records), 2),
        "纯销合计": round(sum(r["纯销合计"] for r in records), 2),
    }

    return {"meta": meta, "records": records, "months": months, "month_labels": month_labels}


def write_js(data: dict, output_path: str):
    """写入 ka_data.js 文件"""
    meta_json = json.dumps(data["meta"], ensure_ascii=False, indent=2)
    records_json = json.dumps(data["records"], ensure_ascii=False, indent=2)

    js_content = f"""// 自动生成，请勿手改。运行 build_ka_data.py 重新生成。
window.KA_META = {meta_json};
window.KA_DATA = {records_json};
"""

    with open(output_path, "w", encoding="utf-8") as f:
        f.write(js_content)

    print(f"[完成] 数据已写入: {output_path}")
    print(f"       事实行数: {data['meta']['事实行数']}")
    print(f"       总部数: {data['meta']['总部数']}")
    print(f"       产品大类数: {data['meta']['产品大类数']}")
    print(f"       销售区数: {data['meta']['销售区数']}")
    print(f"       购进合计: {data['meta']['购进合计']} 万")
    print(f"       纯销合计: {data['meta']['纯销合计']} 万")


def print_template():
    """打印 Excel 模板说明"""
    print("""
╔══════════════════════════════════════════════════════════════════╗
║              Excel / CSV 输入文件格式模板                        ║
╠══════════════════════════════════════════════════════════════════╣
║                                                                  ║
║  必需列（列名严格匹配）:                                         ║
║  ┌─────────┬──────┬─────────┬───────┬───────┬──────────┐       ║
║  │  总部   │ 类型 │ 销售区  │ 省份  │ 产品  │ 购进_202601│       ║
║  ├─────────┼──────┼─────────┼───────┼───────┼──────────┤       ║
║  │益丰大药房│ NKA  │江苏销售区│ 江苏省 │ 阿胶类 │   100.5   │       ║
║  │ ...     │ ...  │ ...     │ ...   │ ...   │   ...     │       ║
║  └─────────┴──────┴─────────┴───────┴───────┴──────────┘       ║
║                                                                  ║
║  月度数据列命名规则:                                             ║
║    购进_YYYYMM  如: 购进_202601, 购进_202602, ...               ║
║    纯销_YYYYMM  如: 纯销_202601, 纯销_202602, ...               ║
║                                                                  ║
║  可选列:                                                         ║
║    购进量  - 购进数量（件/盒）                                   ║
║    纯销量  - 纯销数量（件/盒）                                   ║
║                                                                  ║
║  支持的文件格式: .xlsx, .xls, .csv                               ║
║                                                                  ║
╚══════════════════════════════════════════════════════════════════╝
""")


def main():
    args = parse_args()

    print(f"[信息] 输入文件: {args.input}")
    print(f"[信息] 输出文件: {args.output}")

    try:
        # 读取数据
        df = read_data(args.input)

        # 验证列
        pur_cols, sal_cols = validate_columns(df)

        # 构建数据
        data = build_ka_data(df, pur_cols, sal_cols)

        # 写入文件
        write_js(data, args.output)

        print("\n[提示] 请将生成的 ka_data.js 覆盖到看板文件夹中，刷新浏览器即可看到更新数据。")

    except Exception as e:
        print(f"\n[错误] {e}")
        print_template()
        sys.exit(1)


if __name__ == "__main__":
    main()
