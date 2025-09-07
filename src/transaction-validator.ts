import { Transaction, TransactionInput } from './types';
import { UTXOPoolManager } from './utxo-pool';
import { verify } from './utils/crypto';
import {
  ValidationResult,
  ValidationError,
  VALIDATION_ERRORS,
  createValidationError
} from './errors';

export class TransactionValidator {
  constructor(private utxoPool: UTXOPoolManager) {}

  /**
   * Validate a transaction
   * @param {Transaction} transaction - The transaction to validate
   * @returns {ValidationResult} The validation result
   */
  validateTransaction(transaction: Transaction): ValidationResult {
    const errors: ValidationError[] = [];
    const UTXOsUsados = new Set<string>();
    const transactionData = this.createTransactionDataForSigning_(transaction);

    // Validación inputs vacíos
    if (transaction.inputs.length === 0) {
      errors.push(
        createValidationError(
          VALIDATION_ERRORS.EMPTY_INPUTS,
          'Transaction has no inputs'
        )
      );
    }

    // Validación outputs vacíos
    if (transaction.outputs.length === 0) {
      errors.push(
        createValidationError(
          VALIDATION_ERRORS.EMPTY_OUTPUTS,
          'Transaction has no outputs'
        )
      );
    }

    // Validación de montos menores a cero
    for (const [index, output] of transaction.outputs.entries()) {
      if (output.amount < 0) {
        errors.push(
          createValidationError(
            VALIDATION_ERRORS.NEGATIVE_AMOUNT,
            `Output at index ${index} has negative amount: ${output.amount}`
          )
        );
      }
    }

    // Validación de montos iguales a cero
    for (const [index, output] of transaction.outputs.entries()) {
      if (output.amount == 0) {
        errors.push(
          createValidationError(
            VALIDATION_ERRORS.ZERO_AMOUNT,
            `Output at index ${index} has zero amount`
          )
        );
      }
    }

    for (const input of transaction.inputs) {
      const utxo = this.utxoPool.getUTXO(input.utxoId.txId, input.utxoId.outputIndex);
      const utxoKey = `${input.utxoId.txId}:${input.utxoId.outputIndex}`;

      // 1. Verificación de Existencia de UTXO
      if (!utxo) {
        errors.push(
          createValidationError(
            VALIDATION_ERRORS.UTXO_NOT_FOUND,
            `UTXO not found: ${utxoKey}`
          )
        );
        continue;
      }

      // 4. Prevención de Doble Gasto
      if (UTXOsUsados.has(utxoKey)) {
        errors.push(
          createValidationError(
            VALIDATION_ERRORS.DOUBLE_SPENDING,
            `Double spending detected for ${utxoKey}`
          )
        );
      } else {
        UTXOsUsados.add(utxoKey);
      }

      // 3. Verificación de Firma
      const isValid = verify(transactionData, input.signature, utxo.recipient);
      if (!isValid) {
        errors.push(
          createValidationError(
            VALIDATION_ERRORS.INVALID_SIGNATURE,
            `Invalid signature for ${utxoKey}`
          )
        );
      }
    }

    // 2. Verificación de Balance
    const inputSum = transaction.inputs.reduce((acc, input) => {
      const utxo = this.utxoPool.getUTXO(input.utxoId.txId, input.utxoId.outputIndex);
      return utxo ? acc + utxo.amount : acc;
    }, 0);

    const outputSum = transaction.outputs.reduce((acc, output) => acc + output.amount, 0);

    if (inputSum !== outputSum) {
      errors.push(
        createValidationError(
          VALIDATION_ERRORS.AMOUNT_MISMATCH,
          `Input sum ${inputSum} does not match output sum ${outputSum}`
        )
      );
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Create a deterministic string representation of the transaction for signing
   * This excludes the signatures to prevent circular dependencies
   * @param {Transaction} transaction - The transaction to create a data for signing
   * @returns {string} The string representation of the transaction for signing
   */
  private createTransactionDataForSigning_(transaction: Transaction): string {
    const unsignedTx = {
      id: transaction.id,
      inputs: transaction.inputs.map(input => ({
        utxoId: input.utxoId,
        owner: input.owner
      })),
      outputs: transaction.outputs,
      timestamp: transaction.timestamp
    };

    return JSON.stringify(unsignedTx);
  }
}
