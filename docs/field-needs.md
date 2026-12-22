# 칸 등급 목록 (필수 입력란 기준)

> **이 문서는 생성됩니다. 손으로 고치지 마세요.**
> 다시 뽑기: `npm run docs:field-needs`
> 라이브 채움 횟수까지 보기 (터미널에만 찍힙니다): `npm run docs:field-needs -- --live`

## 세 등급의 기준

`FieldNeed`가 어휘이고 `flow-fields.ts`가 그 집입니다.

| 등급 | 뜻 | 누가 정하나 |
| --- | --- | --- |
| **필수** (`required`) | 무언가가 그것 없이는 거절한다. `.optional()` 없는 스키마, 예약 규칙, 또는 소유자의 문장 | 사실입니다. 고를 것이 없습니다 |
| **기대** (`expected`) | 아무것도 거절하지 않지만 **공정 엔지니어가 그것 없이 장비 앞에서 멈춘다** | **여기만 판단입니다** |
| **선택** (`optional`) | 정당하게 비어 있고, 그 칸 주석이 빈 것의 뜻을 적는다 | 칸마다 이유가 코드에 적혀 있습니다 |

지금 **필수 23 · 기대 26 · 선택 8** 입니다.

**⚠ 미입력 배지는 `need !== "optional"`을 셉니다** (`step-debt.ts`의 두 자리). 그래서
필수와 기대가 배지를 올리고 선택은 안 올립니다.

## 고치는 법

칸 하나의 등급을 바꾸고 싶으면 그 칸의 키로 선언을 찾습니다.

```
grep -n 'key: "<키>"' apps/web/lib/beta/flow-fields.ts
```

**선택으로 내릴 때는 빈 것의 뜻을 한 줄 같이 적습니다.** 그게 `optional`의 기준이고,
이유 없이 내린 칸은 다음 독자에게 아무 말도 하지 않습니다.

## 두 표가 있는 이유

스텝 자기 폼은 `fieldsOf`를 그리고 단계 카드는 `stageFieldsOf`를 그립니다. **선언하는
자리가 다릅니다.** 배지는 둘 다 셉니다.

**단계 카드 표에서 칸 이름 뒤의 괄호는 그 칸이 나오는 변형입니다.** 괄호가 없으면 그
카드가 그리는 변형 전부에 나옵니다. 목표 두께가 그렇습니다.

---

## chip_prep

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | 칩 세로 (mm) | `chipHeightMm` | 예 |
| 필수 | 칩 가로 (mm) | `chipWidthMm` | 예 |
| 필수 | 기판 두께 (µm) | `substrateThicknessUm` | 예 |

---

## cleaning

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | 세정 단계 | `stages` | 예 |

### 단계 카드

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 기대 | 세정 시간 (분) | `durationMin` | 예 |
| 선택 | 구성비율 | `ratioText` | 아니오 |
| 선택 | 온도 (°C) | `temperatureC` | 아니오 |
| 선택 | 초음파 | `ultrasonic` | 아니오 |

---

## resist_coating

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | Dehydration 베이크 여부 | `dehydrationBake` | 예 |
| 필수 | RF ashing 여부 | `rfAshing` | 예 |
| 필수 | 도포 단계 | `stages` | 예 |
| 기대 | Dehydration 베이크 (°C) | `dehydrationBakeC` | 예 |
| 기대 | Dehydration 베이크 시간 (s) | `dehydrationBakeS` | 예 |
| 기대 | 압력 (mTorr) | `rfAshingMtorr` | 예 |
| 기대 | O2 유량 (sccm) | `rfAshingO2Sccm` | 예 |
| 기대 | RF ashing 시간 (s) | `rfAshingS` | 예 |
| 기대 | RF 파워 (W) | `rfAshingW` | 예 |

### 단계 카드

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 기대 | 스핀 시간 (s) | `durationS` | 예 |
| 기대 | 스핀 속도 (rpm) | `rpm` | 예 |
| 기대 | 소프트 베이크 (°C) | `softBakeC` | 예 |
| 기대 | 소프트 베이크 시간 (s) | `softBakeS` | 예 |
| 기대 | 목표 두께 (nm) | `thicknessNm` | 예 |
| 선택 | 가속도 (rpm/s) | `accelRpmPerS` | 아니오 |

---

## ebeam_litho

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | 정렬 마크 | `alignMarks` | 예 |
| 필수 | 노광 종류 | `alignment` | 예 |
| 필수 | 빔 전류 (nA) | `beamCurrentNa` | 예 |
| 필수 | 노광 도즈 | `exposures` | 예 |
| 기대 | 현상 시간 (s) | `developS` | 예 |

---

## etch

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | 식각 시간 (s) | `durationS` | 예 |
| 필수 | 하드마스크 두께 (nm) | `hardMaskThicknessNm` | 예 |
| 필수 | 마스크 타입 | `maskType` | 예 |
| 필수 | 레지스트 두께 (nm) | `resistThicknessNm` | 예 |
| 기대 | 하드 베이크 여부 | `hardBake` | 예 |
| 기대 | 하드 베이크 (°C) | `hardBakeC` | 예 |
| 기대 | 하드 베이크 시간 (s) | `hardBakeS` | 예 |
| 선택 | 식각 대상 막 | `targetFilm` | 아니오 |

---

## cvd

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | 두께 (nm) | `thicknessNm` | 예 |

---

## photolitho

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | 노광량 (mJ/cm²) | `exposureMjCm2` | 예 |
| 필수 | PEB 여부 | `peb` | 예 |
| 기대 | 현상 시간 (s) | `developS` | 예 |
| 기대 | PEB (°C) | `pebC` | 예 |
| 기대 | PEB 시간 (s) | `pebS` | 예 |
| 선택 | 노광할 레이어 | `exposedLayers` | 아니오 |

---

## metal_deposition

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | 리프트오프 여부 | `kind` | 예 |
| 필수 | 증착 방식 | `method` | 예 |
| 필수 | 증착 단계 | `stages` | 예 |

### 단계 카드

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 기대 | Ar 유량 (sccm) (sputter) | `argonSccm` | 예 |
| 기대 | 파워 (W) (sputter) | `powerW` | 예 |
| 기대 | 압력 (mTorr) (sputter) | `pressureMtorr` | 예 |
| 기대 | 증착 속도 (Å/s) (ebeam) | `rateAPerS` | 예 |
| 기대 | 목표 두께 (nm) | `thicknessNm` | 예 |

---

## cmp

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | 연마 단계 | `stages` | 예 |

### 단계 카드

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 기대 | 연마 시간 (s) | `durationS` | 예 |
| 기대 | 목표 제거 두께 (nm) | `removedNm` | 예 |
| 선택 | 목표 거칠기 (nm) | `roughnessRaNm` | 아니오 |

---

## dicing

### 스텝 폼

  칸이 없습니다.

---

## custom

### 스텝 폼

| 등급 | 칸 | 키 | 배지가 세나 |
| --- | --- | --- | --- |
| 필수 | 공정 이름 | `name` | 예 |
| 선택 | 파라미터 | `quantities` | 아니오 |
