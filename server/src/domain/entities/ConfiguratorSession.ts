import {
  type CompatibilityResult,
  type ConfiguratorCategory,
  type ConfiguratorSelection,
  type DateTime,
  type UUID,
} from '../types.js';

export interface ConfiguratorSessionProps {
  id: UUID;
  sessionKeyHash: string;
  selections: ConfiguratorSelection;
  result: CompatibilityResult | null;
  enquiryId: UUID | null;
  createdAt: DateTime;
  expiresAt: DateTime;
}

export class ConfiguratorSession {
  private readonly _id: UUID;
  private readonly _sessionKeyHash: string;
  private _selections: ConfiguratorSelection;
  private _result: CompatibilityResult | null;
  private _enquiryId: UUID | null;
  private readonly _createdAt: DateTime;
  private readonly _expiresAt: DateTime;

  constructor(props: ConfiguratorSessionProps) {
    this._id = props.id;
    this._sessionKeyHash = props.sessionKeyHash;
    this._selections = {
      platformId: props.selections.platformId ?? null,
      frameId: props.selections.frameId ?? null,
      propulsionId: props.selections.propulsionId ?? null,
      payloadIds: [...(props.selections.payloadIds ?? [])],
      electronicsIds: [...(props.selections.electronicsIds ?? [])],
    };
    this._result = props.result ? structuredClone(props.result) : null;
    this._enquiryId = props.enquiryId ?? null;
    this._createdAt = props.createdAt;
    this._expiresAt = props.expiresAt;
  }

  get id(): UUID {
    return this._id;
  }
  get sessionKeyHash(): string {
    return this._sessionKeyHash;
  }
  get selections(): ConfiguratorSelection {
    return {
      ...this._selections,
      payloadIds: [...this._selections.payloadIds],
      electronicsIds: [...this._selections.electronicsIds],
    };
  }
  get result(): CompatibilityResult | null {
    return this._result ? structuredClone(this._result) : null;
  }
  get enquiryId(): UUID | null {
    return this._enquiryId;
  }
  get createdAt(): DateTime {
    return this._createdAt;
  }
  get expiresAt(): DateTime {
    return this._expiresAt;
  }

  selectOption(category: ConfiguratorCategory, optionId: UUID): void {
    switch (category) {
      case 'platform':
        this._selections.platformId = optionId;
        break;
      case 'frame':
        this._selections.frameId = optionId;
        break;
      case 'propulsion':
        this._selections.propulsionId = optionId;
        break;
      case 'payload':
        if (!this._selections.payloadIds.includes(optionId)) {
          this._selections.payloadIds.push(optionId);
        }
        break;
      case 'electronics':
        if (!this._selections.electronicsIds.includes(optionId)) {
          this._selections.electronicsIds.push(optionId);
        }
        break;
    }
  }

  setResult(result: CompatibilityResult): void {
    this._result = structuredClone(result);
  }

  linkEnquiry(enquiryId: UUID): void {
    this._enquiryId = enquiryId;
  }

  toDTO() {
    return {
      id: this._id,
      selections: this.selections,
      result: this.result,
      enquiryId: this._enquiryId,
      createdAt: this._createdAt,
      expiresAt: this._expiresAt,
    };
  }
}
