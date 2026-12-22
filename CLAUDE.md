@AGENTS.md

# Claude에만 해당하는 것

규칙의 원본은 위에서 불러온 `AGENTS.md`다. 여기에는 Claude에서만 통하는 것만 적는다.

- **너의 자리를 먼저 정한다.** 지시문 앞에 Task ID와 Dispatch ID가 있으면 워커다. 지시서와 역할 파일을 따르고 `playbook/PLAYBOOK.md`는 읽지 않아도 된다. 없고 소유자와 대화 중이면 코디네이터다. **일을 시작하기 전에 `playbook/PLAYBOOK.md`를 읽는다.**
- **재개하거나 압축된 직후의 코디네이터는** `.claude/RUN-STATE.md`를 읽고 큐의 맨 위 항목을 이어서 한다. 보고하고 멈추지 않는다. 압축 요약은 이야기를 남기고 큐를 잃는다.
- **이 저장소에서는 `playbook/`이 개인 전역 규칙보다 앞선다.** 전역 규칙에 planner, tdd-guide, code-reviewer를 바로 부르라거나 역할별 모델을 정한 부분이 있어도 여기서는 플레이북의 역할과 모델을 쓴다. 워커는 하위 에이전트를 띄우지 않는다.
- 오래 갈 교훈은 개인 메모리가 아니라 `AGENTS.md`나 `playbook/`에 적는다. Codex는 Claude의 메모리를 읽지 못한다. 공개하면 안 되는 것만 메모리에 둔다.
